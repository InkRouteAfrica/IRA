import { extractText, getDocumentProxy } from 'unpdf';

export interface ExtractedChapter {
  chapterNumber: number;
  title: string;
  content: string;
  wordCount: number;
}

export interface ManuscriptExtractionResult {
  pageCount: number;
  totalWords: number;
  chapters: ExtractedChapter[];
}

const CHAPTER_HEADING_REGEX =
  /^(?:CHAPTER|Chapter|PART|Part|SECTION|Section|PROLOGUE|Prologue|EPILOGUE|Epilogue|INTRODUCTION|Introduction)\b(?:\s+(?:[IVXLCDM]+|\d+|One|Two|Three|Four|Five|Six|Seven|Eight|Nine|Ten|Eleven|Twelve|Thirteen|Fourteen|Fifteen|Sixteen|Seventeen|Eighteen|Nineteen|Twenty))?(?:\s*[:.\-–—]\s*.*)?$/;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Fix hyphenated line breaks
    .replace(/([a-zA-Z])-\n([a-zA-Z])/g, '$1$2')
    // Remove isolated page numbers on their own line
    .replace(/^\s*(?:Page\s+)?\d{1,4}\s*$/gim, '')
    // Collapse excessive blank lines into paragraph markers
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function structureParagraphs(block: string): string {
  const lines = block.split('\n').map((l) => l.trim());
  const paragraphs: string[] = [];
  let buffer: string[] = [];

  for (const line of lines) {
    if (!line) {
      if (buffer.length > 0) {
        paragraphs.push(buffer.join(' '));
        buffer = [];
      }
      continue;
    }

    // If previous line ended with sentence punctuation and current line is short or starts with dialogue quote, start new paragraph
    if (buffer.length > 0) {
      const prev = buffer[buffer.length - 1];
      const startsDialogue = /^["“‘'—–-]/.test(line);
      const prevEndedSentence = /[.!?"”’]$/.test(prev);
      if (startsDialogue && prevEndedSentence) {
        paragraphs.push(buffer.join(' '));
        buffer = [line];
        continue;
      }
    }
    buffer.push(line);
  }
  if (buffer.length > 0) {
    paragraphs.push(buffer.join(' '));
  }
  return paragraphs.filter(Boolean).join('\n\n');
}

export function splitIntoChapters(rawText: string): ExtractedChapter[] {
  const cleaned = normalizeExtractedText(rawText);
  if (!cleaned) {
    return [];
  }

  const lines = cleaned.split('\n');
  const rawSections: { title: string; bodyLines: string[] }[] = [];
  let currentTitle = 'Chapter 1';
  let currentLines: string[] = [];
  let foundExplicitHeading = false;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.length > 0 && trimmed.length <= 120 && CHAPTER_HEADING_REGEX.test(trimmed)) {
      if (currentLines.some((l) => l.trim().length > 0)) {
        rawSections.push({ title: currentTitle, bodyLines: currentLines });
      }
      foundExplicitHeading = true;
      currentTitle = trimmed;
      currentLines = [];
      continue;
    }
    currentLines.push(lines[i]);
  }
  if (currentLines.some((l) => l.trim().length > 0)) {
    rawSections.push({ title: currentTitle, bodyLines: currentLines });
  }

  if (foundExplicitHeading && rawSections.length > 0) {
    return rawSections
      .map((sec, idx) => {
        const content = structureParagraphs(sec.bodyLines.join('\n'));
        return {
          chapterNumber: idx + 1,
          title: sec.title.replace(/^Chapter\s+\d+\s*[:.\-–—]?\s*/i, '').trim() || sec.title,
          content,
          wordCount: countWords(content),
        };
      })
      .filter((ch) => ch.wordCount > 0)
      .map((ch, idx) => ({ ...ch, chapterNumber: idx + 1 }));
  }

  // Fallback: gracefully chunk long manuscripts into balanced reading chapters by paragraph
  const fullContent = structureParagraphs(cleaned);
  const paragraphs = fullContent.split('\n\n').filter(Boolean);
  const totalWords = countWords(fullContent);

  if (totalWords <= 1400 || paragraphs.length <= 4) {
    return [
      {
        chapterNumber: 1,
        title: 'Opening Chapter',
        content: fullContent,
        wordCount: totalWords,
      },
    ];
  }

  const targetWordsPerChapter = 1000;
  const chapters: ExtractedChapter[] = [];
  let chunk: string[] = [];
  let chunkWords = 0;

  for (const para of paragraphs) {
    const w = countWords(para);
    if (chunkWords + w > targetWordsPerChapter && chunk.length > 0) {
      const content = chunk.join('\n\n');
      chapters.push({
        chapterNumber: chapters.length + 1,
        title: `Chapter ${chapters.length + 1}`,
        content,
        wordCount: countWords(content),
      });
      chunk = [];
      chunkWords = 0;
    }
    chunk.push(para);
    chunkWords += w;
  }

  if (chunk.length > 0) {
    const content = chunk.join('\n\n');
    chapters.push({
      chapterNumber: chapters.length + 1,
      title: `Chapter ${chapters.length + 1}`,
      content,
      wordCount: countWords(content),
    });
  }

  return chapters;
}

export function isValidPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export async function processPdfManuscript(buffer: Buffer): Promise<ManuscriptExtractionResult> {
  if (!isValidPdfBuffer(buffer)) {
    throw new Error('Uploaded file is not a valid PDF document.');
  }

  const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const pdf = await getDocumentProxy(uint8);
  const { totalPages, text } = await extractText(pdf, { mergePages: false });

  const pageTexts = Array.isArray(text) ? text : [String(text || '')];
  const combined = pageTexts.join('\n\n');
  const chapters = splitIntoChapters(combined);

  if (chapters.length === 0) {
    throw new Error('No readable text could be extracted from this PDF. Please upload a text-based PDF manuscript rather than a scanned image.');
  }

  const totalWords = chapters.reduce((sum, ch) => sum + ch.wordCount, 0);
  return {
    pageCount: totalPages || pageTexts.length,
    totalWords,
    chapters,
  };
}
