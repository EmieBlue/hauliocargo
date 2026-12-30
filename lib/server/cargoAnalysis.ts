import "server-only";
import { ApiError } from "./auth";
import { CARGO_CATEGORIES, TRUCK_SIZES } from "@/lib/site";

const PROMPT = `You are helping a moving customer from a cargo photo. Look at what's shown and answer two things:

1. Category — choose exactly one:
${CARGO_CATEGORIES.map((c) => `- ${c.title}`).join("\n")}

2. Truck size — choose exactly one, based on how much is shown:
${TRUCK_SIZES.map((s) => `- ${s.title}`).join("\n")}

Reply in exactly this format, two lines, nothing else:
Category: <category>
Size: <size>`;

export type CargoAnalysis = { category: string | null; size: string | null };

/**
 * Replaces the `analyze-cargo` Supabase Edge Function — same prompt, same
 * two-line parse, now importing CARGO_CATEGORIES/TRUCK_SIZES directly from
 * lib/site.ts instead of duplicating the lists (the Edge Function's Deno
 * runtime couldn't import from the Next app; this one can, since it's the
 * same codebase).
 */
export async function analyzeCargoImage(file: File): Promise<CargoAnalysis> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new ApiError(500, "SmartLoad is not configured yet.");

  const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 48,
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: file.type, data: base64 } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    console.error("Anthropic API error", response.status, detail);
    throw new ApiError(502, "SmartLoad couldn't look at that photo right now.");
  }

  const data = await response.json();
  const raw = (data?.content?.[0]?.text ?? "").trim();

  // Parsed independently — if one line doesn't match cleanly, the other can
  // still come through rather than losing both to one bad line.
  const categoryLine = raw.match(/category:\s*(.+)/i)?.[1]?.trim() ?? "";
  const sizeLine = raw.match(/size:\s*(.+)/i)?.[1]?.trim() ?? "";
  const category = CARGO_CATEGORIES.find((c) => c.title.toLowerCase() === categoryLine.toLowerCase())?.title ?? null;
  const size = TRUCK_SIZES.find((s) => s.title.toLowerCase() === sizeLine.toLowerCase())?.title ?? null;

  return { category, size };
}
