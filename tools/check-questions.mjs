import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const applicationMarker = '<!-- ==================== APPLICATION SCRIPT';
const storageMarker = '// ==================== STORAGE KEYS';
const idPattern = /^[a-z0-9_]+$/;

function loadQuestions(filename) {
  const html = readFileSync(filename, 'utf8');
  const applicationStart = html.indexOf(applicationMarker);
  if (applicationStart === -1) {
    throw new Error(`目印「${applicationMarker}」が見つかりません`);
  }

  const scriptStart = html.indexOf('<script>', applicationStart);
  if (scriptStart === -1) {
    throw new Error('APPLICATION SCRIPT の後に <script> が見つかりません');
  }

  const dataStart = scriptStart + '<script>'.length;
  const dataEnd = html.indexOf(storageMarker, dataStart);
  const scriptEnd = html.indexOf('</script>', dataStart);
  if (dataEnd === -1 || (scriptEnd !== -1 && dataEnd > scriptEnd)) {
    throw new Error(`目印「${storageMarker}」が見つかりません`);
  }

  return runInNewContext(`${html.slice(dataStart, dataEnd)}
    ;({
      DEFAULT_QUESTIONS,
      EXTRA_P5_QUESTIONS,
      PART6_SETS,
      PART7_SETS,
      RETIRED_QUESTION_IDS: typeof RETIRED_QUESTION_IDS !== 'undefined' ? RETIRED_QUESTION_IDS : [],
      P5_REORDER: typeof P5_REORDER !== 'undefined' ? P5_REORDER : undefined,
    })`, {}, { filename });
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validateQuestions(data) {
  const errors = [];
  const seenIds = new Map();
  const report = (location, message) => errors.push(`${location}: ${message}`);

  function checkId(id, location) {
    const valid = typeof id === 'string' && idPattern.test(id);
    const label = valid ? id : location;
    if (!valid) {
      report(label, 'id は小文字の英字・数字・アンダースコアからなる空でない文字列にしてください');
    }
    if (typeof id === 'string') {
      if (seenIds.has(id)) {
        report(label, `id が重複しています（${seenIds.get(id)} と ${location}）`);
      } else {
        seenIds.set(id, location);
      }
    }
    return label;
  }

  function checkText(value, label, field, needsBlank = false) {
    if (!isNonEmptyString(value)) {
      report(label, `${field} は空でない文字列にしてください`);
    } else if (needsBlank && !value.includes('_______')) {
      report(label, `${field} に _______ がありません`);
    }
  }

  function checkFourStrings(values, label, field) {
    if (!Array.isArray(values) || values.length !== 4 || !Array.from(values).every(isNonEmptyString)) {
      report(label, `${field} は空でない文字列を 4 つ含む配列にしてください`);
    }
  }

  function checkChoices(question, label, prefix = '') {
    const options = question?.options;
    checkFourStrings(options, label, `${prefix}options`);
    if (Array.isArray(options)) {
      const trimmed = options.filter(isNonEmptyString).map(option => option.trim());
      if (new Set(trimmed).size !== trimmed.length) {
        report(label, `${prefix}options に前後の空白を除くと同じ選択肢があります`);
      }
    }
    const answer = question?.answer;
    if (!Number.isInteger(answer) || answer < 0 || answer > 3) {
      report(label, `${prefix}answer は 0〜3 の整数にしてください`);
    }
  }

  function checkQuestion(question, location) {
    const label = checkId(question?.id, location);
    checkChoices(question, label);
    if (question != null && Object.hasOwn(question, 'rev') &&
        (!Number.isInteger(question.rev) || question.rev < 1)) {
      report(label, 'rev は 1 以上の整数にしてください');
    }
    return label;
  }

  function checkArray(value, label, field, minimum = 0) {
    if (!Array.isArray(value) || value.length < minimum) {
      const count = minimum ? '1 つ以上の要素を含む' : '';
      report(label, `${field} は${count}配列にしてください`);
      return [];
    }
    return value;
  }

  const defaults = checkArray(data.DEFAULT_QUESTIONS, 'DEFAULT_QUESTIONS', '問題データ');
  for (const [index, question] of defaults.entries()) {
    const label = checkQuestion(question, `DEFAULT_QUESTIONS[${index}]`);
    checkText(question?.category, label, 'category');
    checkText(question?.question, label, 'question', true);
    checkText(question?.corePoint, label, 'corePoint');
    checkText(question?.slashReading?.en, label, 'slashReading.en');
    checkText(question?.slashReading?.ja, label, 'slashReading.ja');
    checkFourStrings(question?.optionAnalysis, label, 'optionAnalysis');

    const miniQuiz = question?.miniQuiz;
    if (miniQuiz === null || typeof miniQuiz !== 'object' || Array.isArray(miniQuiz)) {
      report(label, 'miniQuiz に類題オブジェクトが必要です');
      continue;
    }
    checkText(miniQuiz.question, label, 'miniQuiz.question', true);
    checkText(miniQuiz.translation, label, 'miniQuiz.translation');
    checkText(miniQuiz.explanation, label, 'miniQuiz.explanation');
    checkChoices(miniQuiz, label, 'miniQuiz.');
    checkFourStrings(miniQuiz.optionTranslations, label, 'miniQuiz.optionTranslations');
  }

  const extra = checkArray(data.EXTRA_P5_QUESTIONS, 'EXTRA_P5_QUESTIONS', '問題データ');
  for (const [index, question] of extra.entries()) {
    const label = checkQuestion(question, `EXTRA_P5_QUESTIONS[${index}]`);
    for (const field of ['type', 'ja', 'hint', 'explanation']) {
      checkText(question?.[field], label, field);
    }
    checkText(question?.sentence, label, 'sentence', true);
  }

  function checkSets(name, part) {
    const sets = checkArray(data[name], name, 'セットデータ');
    let questionCount = 0;
    for (const [index, set] of sets.entries()) {
      const location = `${name}[${index}]`;
      const label = checkId(set?.id, location);
      if (set?.part !== part) {
        report(label, `part は ${part} にしてください`);
      }
      checkText(set?.title, label, 'title');

      const docs = checkArray(set?.docs, label, 'docs', 1);
      for (const [docIndex, doc] of docs.entries()) {
        checkText(doc?.body, label, `docs[${docIndex}].body`);
      }
      if (!Array.isArray(set?.translations) ||
          (Array.isArray(set?.docs) && set.translations.length !== docs.length)) {
        report(label, 'translations は docs と同じ長さの配列にしてください');
      }

      const questions = checkArray(set?.questions, label, 'questions', 1);
      questionCount += questions.length;
      for (const [questionIndex, question] of questions.entries()) {
        const questionLabel = checkQuestion(question, `${location}.questions[${questionIndex}]`);
        checkText(question?.prompt, questionLabel, 'prompt');
        checkText(question?.corePoint, questionLabel, 'corePoint');
        checkFourStrings(question?.optionAnalysis, questionLabel, 'optionAnalysis');

        if (part === 'part6') {
          const blankNum = question?.blankNum;
          if (!Number.isInteger(blankNum) || blankNum < 1) {
            report(questionLabel, 'blankNum は 1 以上の整数にしてください');
          } else if (!docs.some(doc => typeof doc?.body === 'string' && doc.body.includes(`[${blankNum}]`))) {
            report(questionLabel, `docs の本文に [${blankNum}] がありません`);
          }
        }
      }
    }
    return `${sets.length} セット ${questionCount} 問`;
  }

  const part6 = checkSets('PART6_SETS', 'part6');
  const part7 = checkSets('PART7_SETS', 'part7');
  const defaultIds = new Set(defaults.map(question => question?.id));
  const retiredIds = checkArray(data.RETIRED_QUESTION_IDS, 'RETIRED_QUESTION_IDS', '削除対象 ID');
  for (const [index, id] of retiredIds.entries()) {
    if (defaultIds.has(id)) {
      const label = typeof id === 'string' && idPattern.test(id) ? id : `RETIRED_QUESTION_IDS[${index}]`;
      report(label, 'RETIRED_QUESTION_IDS の ID が DEFAULT_QUESTIONS に残っています');
    }
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function checkReorderItem(item, label, { expectedText, choices, requireJa }) {
    if (!isPlainObject(item)) {
      report(label, '並び替えデータはオブジェクトにしてください');
      return;
    }
    if (requireJa) {
      checkText(item.ja, label, 'ja');
    }

    const chunks = item.chunks;
    if (!Array.isArray(chunks) || chunks.length < 4 || chunks.length > 7 ||
        !chunks.every(isNonEmptyString)) {
      report(label, 'chunks は 4〜7 個の空でない文字列を含む配列にしてください');
      return;
    }

    const blankIndexes = [];
    for (let i = 0; i < chunks.length; i++) {
      if (chunks[i].includes('_______')) {
        blankIndexes.push(i);
      }
    }
    if (blankIndexes.length !== 1) {
      report(label, 'chunks には _______ を含む語句をちょうど 1 つ入れてください');
    }

    if (expectedText !== null && isNonEmptyString(expectedText) && chunks.join(' ') !== expectedText) {
      report(label, 'chunks を半角空白でつないだ文が問題文と一致しません');
    }

    if (blankIndexes.length === 1) {
      const blankIndex = blankIndexes[0];
      const blankChunk = chunks[blankIndex];
      const seenChunks = new Set();
      for (let i = 0; i < chunks.length; i++) {
        if (i === blankIndex) continue;
        const chunk = chunks[i];
        if (seenChunks.has(chunk)) {
          report(label, `chunks に重複した語句「${chunk}」があります`);
        } else {
          seenChunks.add(chunk);
        }
      }
      for (const choice of choices) {
        const filled = blankChunk.replace('_______', choice.trim());
        if (seenChunks.has(filled)) {
          report(label, `空所を「${choice}」で埋めた語句「${filled}」が他の語句と重複しています`);
        }
      }
    }

    if (Object.hasOwn(item, 'alts') && item.alts !== undefined) {
      if (!Array.isArray(item.alts)) {
        report(label, 'alts は配列にしてください');
      } else {
        for (const [altIndex, alt] of item.alts.entries()) {
          if (!Array.isArray(alt) || alt.length !== chunks.length ||
              !alt.every(idx => Number.isInteger(idx) && idx >= 0 && idx < chunks.length) ||
              new Set(alt).size !== chunks.length) {
            report(label, `alts[${altIndex}] は 0〜${chunks.length - 1} の並べ替えにしてください`);
          } else if (alt.every((idx, pos) => idx === pos)) {
            report(label, `alts[${altIndex}] が chunks の順そのものになっています`);
          }
        }
      }
    }
  }

  let reorderQuestionCount = 0;
  let reorderMockCount = 0;
  const reorder = data.P5_REORDER;
  if (reorder === undefined) {
    report('P5_REORDER', 'P5_REORDER が定義されていません');
  } else if (!isPlainObject(reorder)) {
    report('P5_REORDER', 'P5_REORDER はオブジェクトにしてください');
  } else {
    const reorderQuestions = reorder.questions;
    if (!isPlainObject(reorderQuestions)) {
      report('P5_REORDER.questions', 'questions はオブジェクトにしてください');
    } else {
      const defaultById = new Map();
      for (const question of defaults) {
        if (isNonEmptyString(question?.id) && !defaultById.has(question.id)) {
          defaultById.set(question.id, question);
        }
      }
      const extraById = new Map();
      for (const question of extra) {
        if (isNonEmptyString(question?.id) && !extraById.has(question.id)) {
          extraById.set(question.id, question);
        }
      }

      for (const [id, question] of defaultById.entries()) {
        if (!Object.hasOwn(reorderQuestions, id)) {
          report(id, 'P5_REORDER.questions に項目がありません');
        } else {
          const choices = Array.isArray(question?.options) ? question.options.filter(isNonEmptyString) : [];
          checkReorderItem(reorderQuestions[id], id, {
            expectedText: question?.question,
            choices,
            requireJa: true,
          });
        }
      }

      for (const [id, question] of extraById.entries()) {
        if (!Object.hasOwn(reorderQuestions, id)) {
          report(id, 'P5_REORDER.questions に項目がありません');
        } else {
          const choices = Array.isArray(question?.options) ? question.options.filter(isNonEmptyString) : [];
          checkReorderItem(reorderQuestions[id], id, {
            expectedText: question?.sentence,
            choices,
            requireJa: false,
          });
        }
      }

      const reorderKeys = Object.keys(reorderQuestions);
      reorderQuestionCount = reorderKeys.length;
      for (const id of reorderKeys) {
        if (!defaultById.has(id) && !extraById.has(id)) {
          report(id, 'P5_REORDER.questions に余分な ID があります');
        }
      }
    }

    const reorderMock = checkArray(reorder.mock, 'P5_REORDER.mock', '模試データ');
    reorderMockCount = reorderMock.length;
    for (const [index, item] of reorderMock.entries()) {
      const label = checkId(item?.id, `P5_REORDER.mock[${index}]`);
      for (const field of ['topic', 'answer', 'decoy', 'explanation']) {
        checkText(item?.[field], label, field);
      }
      if (isNonEmptyString(item?.answer) && isNonEmptyString(item?.decoy) &&
          item.answer.trim() === item.decoy.trim()) {
        report(label, 'answer と decoy は違う文字列にしてください');
      }
      const choices = [item?.answer, item?.decoy].filter(isNonEmptyString);
      checkReorderItem(item, label, {
        expectedText: null,
        choices,
        requireJa: true,
      });
    }
  }

  if (errors.length) {
    for (const error of errors) console.log(error);
    console.log(`NG: ${errors.length} 件`);
    return 1;
  }

  console.log(`OK: 本編 ${defaults.length} 問 / Extra ${extra.length} 問 / Part 6 ${part6} / Part 7 ${part7} / 並び替え ${reorderQuestionCount} 問＋模試 ${reorderMockCount} 問`);
  return 0;
}

function main() {
  const filename = process.argv[2] ?? fileURLToPath(new URL('../index.html', import.meta.url));
  let data;
  try {
    data = loadQuestions(filename);
  } catch (error) {
    console.error(`${filename}: ${String(error)}`);
    return 2;
  }
  return validateQuestions(data);
}

process.exitCode = main();
