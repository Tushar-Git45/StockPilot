import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const execFileAsync = promisify(execFile);

const ALLOWED_KEYS = [
  "sku_costs",
  "orders",
  "returns",
  "settlements",
  "ad_spend",
  "inventory",
] as const;

export async function POST(req: NextRequest) {
  const root = process.cwd();
  const sampleDir = path.join(root, "data", "sample");
  const uploadDir = path.join(root, "data", "uploads");
  const outputDir = path.join(root, "data", "output");
  const scriptPath = path.join(root, "engine", "processor.py");

  try {
    const contentType = req.headers.get("content-type") ?? "";
    let inputDir = sampleDir;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      await mkdir(uploadDir, { recursive: true });

      let uploadedCount = 0;
      for (const key of ALLOWED_KEYS) {
        const uploaded = formData.get(key);
        const dest = path.join(uploadDir, `${key}.csv`);
        if (uploaded instanceof File && uploaded.size > 0) {
          const buf = Buffer.from(await uploaded.arrayBuffer());
          await writeFile(dest, buf);
          uploadedCount += 1;
        } else {
          try {
            await copyFile(path.join(sampleDir, `${key}.csv`), dest);
          } catch {
            // ignore if missing
          }
        }
      }
      if (uploadedCount === 0) {
        return NextResponse.json(
          { error: "Please select at least one CSV file to upload." },
          { status: 400 }
        );
      }
      inputDir = uploadDir;
    }

    await execFileAsync("python", [scriptPath, "--input", inputDir, "--output", outputDir], {
      cwd: root,
      timeout: 30000,
    });

    const raw = await readFile(path.join(outputDir, "dashboard_data.json"), "utf-8");
    return NextResponse.json(JSON.parse(raw));
  } catch (err) {
    const code = err && typeof err === "object" && "code" in err ? String((err as NodeJS.ErrnoException).code) : "";
    if (code === "ENOENT" || process.env.VERCEL === "1") {
      return NextResponse.json(
        {
          error:
            "Live CSV processing requires the Python + Pandas engine worker (available locally). On Vercel serverless, the precomputed sample dashboard and CSV exports remain fully active.",
        },
        { status: 501 }
      );
    }
    const message = err instanceof Error ? err.message : "Processing failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
