"use client";

import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@yuhuanowo/yunui";
import { PageEmptyState } from "@yuhuanowo/yunui/patterns";

/** The 404 page's content: a client piece because YunUI's empty state takes its icon as a component. */
export function NotFoundView({ title, description, home }: { title: string; description: string; home: string }) {
  return (
    <PageEmptyState
      icon={Compass}
      title={title}
      description={description}
      action={
        <Button asChild variant="primary">
          <Link href="/">{home}</Link>
        </Button>
      }
    />
  );
}
