import { serveBlob } from "../../_blob";

export async function GET(_req: Request, { params }: RouteContext<"/api/scenes/[id]/thumbnail">) {
  return serveBlob(params, "thumb");
}
