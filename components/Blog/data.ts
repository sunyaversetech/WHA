import { connectToDb } from "@/lib/db";
import { Blog } from "@/server/models/Blog.model";
import { readingTimeFromHtml } from "./reading-time";

// The listing loader (server/lib/getBlogListData.ts) leaves post bodies out
// to keep the payload small, but the story cards show "N min read". This
// fetches just the bodies of the posts on screen and returns minutes per
// post id. Best-effort: on any error the cards simply omit the minutes.
export async function getReadingMinutes(ids: string[]): Promise<Record<string, number>> {
  if (ids.length === 0) return {};
  try {
    await connectToDb();
    const docs = await Blog.find({ _id: { $in: ids } }, "content").lean<{ _id: unknown; content?: string }[]>();
    return Object.fromEntries(docs.map((d) => [String(d._id), readingTimeFromHtml(d.content || "")]));
  } catch (err) {
    console.error("getReadingMinutes: failed, omitting reading times", err);
    return {};
  }
}
