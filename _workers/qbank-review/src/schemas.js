// Zod schemas for the three structured outputs. Only src/claude.js imports this file (the review logic itself
// has no dependency on zod or the SDK). Structured outputs do not support min/max lengths or numeric ranges, so
// those rules are enforced afterwards by the ported repository validator (src/validate.js).
import { z } from "zod";
import { STEPS, SYSTEMS, DISCIPLINES } from "./validate.js";

const LETTER = z.enum(["A", "B", "C", "D", "E", "F", "G", "H"]);
const KIND = z.enum(["wrong-key", "two-answers", "outdated", "explanation-error", "unclear", "typo", "other"]);

export const ModelQuestion = z.object({
  id: z.string(),
  step: z.enum(STEPS),
  system: z.enum(SYSTEMS),
  discipline: z.enum(DISCIPLINES),
  topic: z.string(),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  tags: z.array(z.string()),
  stem: z.string(),
  table: z.object({ caption: z.string().optional(), headers: z.array(z.string()), rows: z.array(z.array(z.string())) }).optional(),
  lead: z.string(),
  choices: z.array(z.object({ id: LETTER, text: z.string() })),
  answer: LETTER,
  explanation: z.object({
    summary: z.string(),
    correct: z.string(),
    distractors: z.array(z.object({ choice: LETTER, text: z.string() })),
    pearl: z.string(),
    imgNote: z.string().optional(),
    highYield: z.array(z.string()),
    mnemonic: z.object({
      type: z.enum(["acronym", "phrase", "image"]),
      source: z.enum(["classic", "original"]),
      text: z.string(),
      meaningList: z.array(z.string()).optional(),
      meaningText: z.string().optional(),
      note: z.string().optional(),
    }).optional(),
  }),
  glossary: z.array(z.object({ term: z.string(), plain: z.string() })).optional(),
  refs: z.array(z.string()),
  status: z.enum(["draft-ai", "physician-reviewed"]),
});

export const JudgeOutput = z.object({
  verdict: z.enum(["flawed", "sound", "uncertain"]),
  reasoning: z.string(),
  issues: z.array(z.object({ type: KIND, detail: z.string() })),
  correctedQuestion: ModelQuestion.optional(),
  changeSummary: z.string().optional(),
  keyChanged: z.boolean().optional(),
  messageToLearner: z.string(),
});

export const SolveOutput = z.object({
  answer: LETTER,
  confidence: z.enum(["low", "medium", "high"]),
  justification: z.string(),
});

export const CheckOutput = z.object({
  keyCorrect: z.boolean(),
  singleBestAnswer: z.boolean(),
  materialFlaw: z.boolean(),
  flaws: z.array(z.string()),
  assessment: z.string(),
});

export const SCHEMAS = { judge: JudgeOutput, solve: SolveOutput, check: CheckOutput };
