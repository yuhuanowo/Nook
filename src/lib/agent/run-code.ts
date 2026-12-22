import "server-only";
import { newQuickJSWASMModuleFromVariant, shouldInterruptAfterDeadline, type QuickJSWASMModule } from "quickjs-emscripten-core";
import variant from "@jitl/quickjs-wasmfile-release-sync";

/*
 * Running code for the companion, safely (8f). Not a shell: Bash would need an OS sandbox (bubblewrap) that a plain
 * Docker container doesn't allow without loosening the host's own protection. Instead JavaScript runs in QuickJS
 * compiled to WebAssembly: its own heap, no file system, no network, no process, no timers, nothing of Node's. It gets
 * only what is handed in (files' text, by name) and hands back what it prints and the files it writes; a time and a
 * memory limit stop it. Good for sums, statistics, tables from a CSV, data for a chart.
 */

export const LIMITS = { ms: 5_000, memory: 64 * 1024 * 1024, output: 200_000, files: 10, fileBytes: 2 * 1024 * 1024 };

let engine: Promise<QuickJSWASMModule> | null = null;
const quickjs = () => (engine ??= newQuickJSWASMModuleFromVariant(variant));

export interface RunResult {
  ok: boolean;
  /** what console.log printed (and the last expression's value), cut at the output limit */
  output: string;
  error?: string;
  /** files the code wrote with writeFile(path, text) */
  files: Record<string, string>;
  ms: number;
}

/** Run `code` with `files` readable by readFile(name); returns what it printed and the files it wrote. */
export async function runCode(code: string, files: Record<string, string> = {}): Promise<RunResult> {
  const QuickJS = await quickjs();
  const started = Date.now();
  const runtime = QuickJS.newRuntime();
  runtime.setMemoryLimit(LIMITS.memory);
  runtime.setMaxStackSize(1024 * 1024);
  runtime.setInterruptHandler(shouldInterruptAfterDeadline(started + LIMITS.ms));
  const vm = runtime.newContext();
  let output = "";
  let cut = false;
  const written: Record<string, string> = {};
  const print = (s: string) => {
    if (cut) return;
    if (output.length + s.length + 1 > LIMITS.output) {
      output += s.slice(0, Math.max(0, LIMITS.output - output.length)) + "\n…（輸出太長，後面省略）";
      cut = true;
    } else output += s + "\n";
  };
  const show = (v: unknown) => (typeof v === "string" ? v : (JSON.stringify(v, null, 2) ?? String(v)));
  try {
    const consoleObj = vm.newObject();
    for (const name of ["log", "info", "warn", "error"]) {
      const fn = vm.newFunction(name, (...args) => {
        print(args.map((a) => show(vm.dump(a))).join(" "));
      });
      vm.setProp(consoleObj, name, fn);
      fn.dispose();
    }
    vm.setProp(vm.global, "console", consoleObj);
    consoleObj.dispose();

    const read = vm.newFunction("readFile", (nameHandle) => {
      const name = vm.getString(nameHandle);
      if (!(name in files)) return { error: vm.newError(`沒有這個檔案：${name}（只能讀這次交給程式的檔案：${Object.keys(files).join("、") || "沒有"}）`) };
      return vm.newString(files[name]);
    });
    vm.setProp(vm.global, "readFile", read);
    read.dispose();

    const write = vm.newFunction("writeFile", (nameHandle, textHandle) => {
      const name = vm.getString(nameHandle);
      const text = vm.typeof(textHandle) === "string" ? vm.getString(textHandle) : show(vm.dump(textHandle));
      if (!(name in written) && Object.keys(written).length >= LIMITS.files) return { error: vm.newError(`最多寫 ${LIMITS.files} 個檔案`) };
      if (Buffer.byteLength(text) > LIMITS.fileBytes) return { error: vm.newError("檔案太大（一個最多 2 MB）") };
      written[name] = text;
      return vm.undefined;
    });
    vm.setProp(vm.global, "writeFile", write);
    write.dispose();

    const fail = (handle: { dispose: () => void } & object) => {
      const e = vm.dump(handle as never) as { name?: string; message?: string } | string;
      handle.dispose();
      const message = typeof e === "string" ? e : `${e?.name ?? "Error"}: ${e?.message ?? ""}`;
      const timedOut = Date.now() - started >= LIMITS.ms - 50 || /interrupted/i.test(message);
      return {
        ok: false,
        output,
        error: timedOut ? `超過 ${LIMITS.ms / 1000} 秒，停下來了（是不是有無限迴圈？）` : /out of memory/i.test(message) ? "記憶體用完了（最多 64 MB）" : message,
        files: written,
        ms: Date.now() - started,
      };
    };
    const r = vm.evalCode(code, "code.js");
    if (r.error) return fail(r.error);
    // a promise (async code, import()) is settled first: its jobs run inside the same limits
    runtime.executePendingJobs();
    const state = vm.getPromiseState(r.value);
    if (state.type === "rejected") {
      r.value.dispose();
      return fail(state.error);
    }
    if (state.type === "pending") {
      r.value.dispose();
      return { ok: false, output, error: "程式在等一件永遠不會來的事（這裡沒有計時器、網路或檔案系統）", files: written, ms: Date.now() - started };
    }
    const value = vm.dump(state.value);
    if (!state.notAPromise) state.value.dispose();
    r.value.dispose();
    if (value !== undefined) print(`→ ${show(value)}`);
    return { ok: true, output, files: written, ms: Date.now() - started };
  } finally {
    vm.dispose();
    runtime.dispose();
  }
}
