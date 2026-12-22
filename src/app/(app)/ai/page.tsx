import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canSeePath } from "@/lib/visibility-server";
import { aiProvider } from "@/lib/ai/claude";
import { AiView } from "./AiView";

export const dynamic = "force-dynamic";
// Las acciones de esta página esperan a la IA, que puede encadenar varios pasos.
export const maxDuration = 300;

export default async function AiPage() {
  const user = await requireUser();
  if (!(await canSeePath(user, "/ai"))) return notFound();
  return <AiView configured={aiProvider() !== null} />;
}
