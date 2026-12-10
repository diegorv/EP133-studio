export function sampleWavFilename(slot: number, name: string): string {
  const stem = Array.from(`${String(slot).padStart(3, "0")} ${name}`)
    .slice(0, 60)
    .map((ch) => (/[\p{L}\p{N}_-]/u.test(ch) ? ch : "_"))
    .join("");
  return `${stem}.wav`;
}
