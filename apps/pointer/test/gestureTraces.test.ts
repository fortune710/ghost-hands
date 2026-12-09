import { afterEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Gesture } from '@ghost-hands/protocol';
import { PosePipeline, type PipelineCtrlEvent } from '../src/tracking/posePipeline';
import type { HandSample } from '../src/tracking/landmarks';

type Trace = {
  version: 1;
  expected: string[];
  expectPoint?: boolean;
  frames: Array<{ tMs: number; sample: HandSample | null }>;
};

const directory = resolve(__dirname, 'traces');
const files = readdirSync(directory).filter((file) => file.endsWith('.json'));
afterEach(() => vi.restoreAllMocks());

describe('recorded landmark regression', () => {
  if (!files.length) it.skip('requires real recorded landmark traces', () => {});
  for (const file of files) {
    it(`replays ${file}`, () => {
      const trace = JSON.parse(readFileSync(resolve(directory, file), 'utf8')) as Trace;
      expect(trace.version).toBe(1);
      expect(trace.frames.length).toBeGreaterThan(0);
      let now = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const pipeline = new PosePipeline();
      const events: PipelineCtrlEvent[] = [];
      let points = 0;
      for (const frame of trace.frames) {
        now = frame.tMs;
        const result = pipeline.update(frame.sample);
        events.push(...result.events);
        if (result.frame.gesture === Gesture.Point) points++;
      }
      expect(events.map((event) => event.t === 'stroke_end' ? `${event.t}:${event.kind}` : event.t)).toEqual(trace.expected);
      if (trace.expectPoint) expect(points).toBeGreaterThan(0);
    });
  }
});
