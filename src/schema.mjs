import { z } from 'zod';

const preview = z
  .object({
    type: z.enum(['html', 'image', 'diagram', 'code']),
    content: z.string().describe('html: a self-contained mock-up, may include <style> and <script>. image: absolute path of a local file. diagram: Mermaid source. code: the code.'),
    language: z.string().optional().describe('For code, e.g. ruby, typescript, sql.'),
    caption: z.string().optional(),
  })
  .describe('Something to look at.');

const option = z.object({
  label: z.string().describe('Short name. This is what comes back as the answer.'),
  summary: z.string().describe('What the person gets if they pick this, in one or two plain sentences.'),
  pros: z.array(z.string()).optional(),
  cons: z.array(z.string()).optional(),
  recommended: z.boolean().optional().describe('Mark at most one per question: the first.'),
  preview: preview.optional().describe('Use a working html mock-up for anything visual, copying the real screen\'s colours and labels.'),
});

const question = z.object({
  id: z.string().describe('Key of the answer you get back, e.g. "layout".'),
  question: z.string(),
  help: z.string().optional().describe('One line of context.'),
  options: z.array(option).min(2).optional().describe('Every realistic option, ranked best first: the page numbers them in this order. Leave out to ask for free text.'),
  multiple: z.boolean().optional().describe('Allow picking several. The answer is then a list.'),
});

const point = z.object({ title: z.string(), detail: z.string(), where: z.string().optional().describe('File path or place.') });

const trivia = z.object({
  title: z.string().describe('The question the person would ask, e.g. "Why does this association need inverse_of?"'),
  explanation: z.string().optional(),
  code: z.string().optional().describe('Real code from the work, not an invented example.'),
  language: z.string().optional(),
  where: z.string().optional().describe('File path the code comes from.'),
  terms: z
    .array(
      z.object({
        term: z.string(),
        from: z.string().optional().describe('Where it comes from: Rails, React, a named package, CSS, the person\'s own code.'),
        meaning: z.string().describe('What it does, why it is needed here, and what happens without it.'),
      }),
    )
    .optional(),
});

export const pageShape = {
  title: z.string().describe('The decision or the result, in one plain sentence.'),
  intro: z.string().optional().describe('Why it matters, in one or two sentences.'),
  before: preview.optional().describe('How it is today. Use with `after`.'),
  after: preview.optional().describe('How it will be, or is now.'),
  questions: z.array(question).max(6).optional().describe('What to decide, all about one topic. Leave out for a page that only explains: the person can still send a note back.'),
  explained: z.array(point).optional().describe('The steps or parts of an explanation, in reading order. For something that changes, use `changed`.'),
  changed: z.array(point).optional().describe('What changes for people using or maintaining it.'),
  unchanged: z.array(point).optional().describe('What stays the same that they might worry about.'),
  diagram: z.string().optional().describe('Mermaid source showing how it works.'),
  checks: z.array(z.object({ status: z.enum(['checked', 'not_checked', 'know_this']), detail: z.string() })).optional().describe('For finished work: what was and was not verified.'),
  trivia: z.array(trivia).min(1).max(6).describe('Teach the unfamiliar parts of this work: framework options, library settings, legacy code. Check facts against the installed version first.'),
};
