# Real landmark regression traces

Use the camera mode in `/dev/pointer`, then select **Record landmark trace**.
Perform one gesture and select **Save landmark trace**. The downloaded JSON
contains hand landmarks and timing, never video. Review it before sharing.

Save the file here with an anonymous name (for example `point-01.json`). Edit
`expected` to the exact control events expected in order: `stroke_start`,
`stroke_end:free`, `stroke_end:arrow`, `stroke_end:discard`, or `clear`. For
pointing traces set `"expectPoint": true`; for negatives leave `expected` empty.
Use at least three recordings each for point, pinch-draw, arrow flick and palm
clear, plus negative examples, including a one-minute pointing-only trace.
Use different people/lighting where possible, with participant consent.

Run `bun run --filter @ghost-hands/pointer test`. A skipped test indicates no
recordings are present; it is not evidence that M1 has passed. Count passing
gesture recordings and false strokes per minute separately and record the
results in `docs/m1-verification.md`. Synthetic examples are not substitutes
for captured traces.
