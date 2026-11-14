// Конфигурация Supabase (берется из config.js / .env)
let SUPABASE_URL = '';
let SUPABASE_ANON_KEY = '';
let supabaseClient = null;

if (window.APP_CONFIG) {
  SUPABASE_URL = window.APP_CONFIG.SUPABASE_URL;
  SUPABASE_ANON_KEY = window.APP_CONFIG.SUPABASE_ANON_KEY;
}

if (window.supabase && SUPABASE_URL && !SUPABASE_URL.includes('ВАШ')) {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

const QUESTIONS_SHEET_ID = ''; // ID Google Таблицы с вопросами (резерв)
const QUESTIONS_SHEET_NAME = 'Вопросы';
const ANSWER_LETTERS = ['а', 'б', 'в', 'г', 'д', 'е'];

let allQuestions = null;
let quizQuestions = [];
let currentQuestionIndex = 0;
let userScore = 0;
let userName = '';
let userGroup = '';
let selectedCategory = 'all';
let userAnswers = []; // выбранные ответы пользователя (текст вариантов)

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
  document.getElementById(pageId).classList.add('active');
}

async function loadQuestions() {
  console.log('Загрузка вопросов...');

  // Если Supabase настроен, пробуем загрузить из него
  if (supabaseClient) {
    try {
      await loadQuestionsFromSupabase();
      const total = (allQuestions?.algebra?.length || 0) + (allQuestions?.geometry?.length || 0) + (allQuestions?.trigonometry?.length || 0);
      if (total > 0) {
        console.log('Вопросы загружены из Supabase:', total);
        return;
      }
      console.warn('Supabase вернул 0 вопросов, пробуем questions.json...');
    } catch (err) {
      console.warn('Ошибка загрузки из Supabase:', err.message, 'пробуем questions.json...');
    }
  }

  // Резерв: questions.json
  try {
    const response = await fetch('questions.json');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    allQuestions = await response.json();
    console.log('Вопросы загружены из questions.json');
  } catch (err) {
    console.error('Не удалось загрузить вопросы:', err.message);
    alert('Не удалось загрузить вопросы.\n\nВозможные причины:\n1. Откройте страницу через локальный сервер (python3 -m http.server 8000), а не напрямую через file://\n2. Если используете Supabase — проверьте, что таблицы созданы и в них есть вопросы\n3. Проверьте консоль браузера (F12) на ошибки');
    throw err;
  }

  // correctAnswers из отдельного поля (без привязки к объектам вопросов)
  window.correctAnswersByQuestion = new Map();
  if (allQuestions.correctAnswers) {
    for (const category of Object.keys(allQuestions.correctAnswers)) {
      const questions = allQuestions[category] || [];
      const indices = allQuestions.correctAnswers[category] || [];
      indices.forEach((idx, i) => {
        if (questions[i]) {
          window.correctAnswersByQuestion.set(questions[i].question, questions[i].answers[idx]);
        }
      });
    }
  }
}

async function loadQuestionsFromSupabase() {
  if (!supabaseClient) throw new Error('Supabase не настроен');

  console.log('Запрос вопросов из Supabase...');

  const { data, error } = await supabaseClient
    .from('test_questions')
    .select('id, category, question_text, answers, image_url')
    .order('id');

  if (error) throw error;

  console.log('Получено вопросов из Supabase:', data?.length || 0);

  const byCategory = { algebra: [], geometry: [], trigonometry: [] };

  data.forEach(q => {
    const cat = byCategory[q.category] || byCategory.algebra;
    cat.push({
      id: q.id,
      question: q.question_text,
      answers: q.answers || [],
      Image: q.image_url || ''
    });
  });

  allQuestions = byCategory;
}

function getQuestionsSheetCsvUrl() {
  return 'https://docs.google.com/spreadsheets/d/' + QUESTIONS_SHEET_ID +
    '/gviz/tq?tqx=out:csv&sheet=' + encodeURIComponent(QUESTIONS_SHEET_NAME);
}

async function loadQuestionsFromSheet() {
  if (!QUESTIONS_SHEET_ID) {
    throw new Error('QUESTIONS_SHEET_ID не указан в script.js.');
  }

  try {
    const response = await fetch(getQuestionsSheetCsvUrl());
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const rows = parseCSV(await response.text());

    const byCategory = { algebra: [], geometry: [], trigonometry: [] };

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      if (r.length < 7 || r.every(cell => cell.trim() === '')) continue;

      const category = r[0].trim().toLowerCase();
      const questionText = r[1].trim();
      const answers = [r[2], r[3], r[4], r[5]].map(a => a.trim()).filter(a => a !== '');
      const imageUrl = r[7] ? r[7].trim() : '';

      const cat = byCategory[category] || byCategory.algebra;
      cat.push({
        question: questionText,
        answers: answers,
        Image: imageUrl
      });
    }

    allQuestions = byCategory;
  } catch (error) {
    throw error;
  }
}

function getAllQuestions() {
  return [...allQuestions.algebra, ...allQuestions.geometry, ...allQuestions.trigonometry];
}

function getSelectedQuestions() {
  if (!allQuestions) return [];

  const selectedRadio = document.querySelector('input[name="theme"]:checked');
  selectedCategory = selectedRadio ? selectedRadio.value : 'algebra';

  const result = [];
  if (selectedCategory === 'algebra') result.push(...allQuestions.algebra);
  if (selectedCategory === 'geometry') result.push(...allQuestions.geometry);
  if (selectedCategory === 'trigonometry') result.push(...allQuestions.trigonometry);
  return result;
}

function updateQuestionCount() {
  const count = getSelectedQuestions().length;
  document.getElementById('question-count').textContent = 'Вопросов: ' + count;
}

function startTest() {
  userName = document.getElementById('name-input').value.trim();
  userGroup = document.getElementById('group-input').value.trim();

  if (!userName) {
    alert('Пожалуйста, введите фамилию и имя.');
    return;
  }

  const selectedRadio = document.querySelector('input[name="theme"]:checked');
  selectedCategory = selectedRadio ? selectedRadio.value : 'algebra';

  quizQuestions = getSelectedQuestions();
  currentQuestionIndex = 0;
  userScore = 0;
  userAnswers = new Array(quizQuestions.length).fill(null);

  showPage('test');
  renderQuestion();
}

function renderQuestion() {
  const question = quizQuestions[currentQuestionIndex];

  document.getElementById('question-number').textContent =
    'Вопрос ' + (currentQuestionIndex + 1) + ' из ' + quizQuestions.length;
  document.getElementById('question-text').textContent = question.question;

  const imageEl = document.getElementById('question-image');
  if (question.Image) {
    imageEl.src = question.Image;
    imageEl.style.display = 'block';
  } else {
    imageEl.style.display = 'none';
    imageEl.src = '';
  }

  const container = document.getElementById('answers-container');
  container.innerHTML = '';

  question.answers.forEach((answer, index) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'checkbox-button-container';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'btn-check-input answer-input';
    input.value = answer;
    input.id = 'answer-' + Math.random().toString(36).slice(2);

    // Восстанавливаем выбор, если вопрос уже был пройден
    if (userAnswers[currentQuestionIndex] === answer) {
      input.checked = true;
    }

    const label = document.createElement('label');
    label.className = 'btn-check-label';
    label.htmlFor = input.id;
    label.textContent = ANSWER_LETTERS[index] + ') ' + answer;

    wrapper.appendChild(input);
    wrapper.appendChild(label);
    container.appendChild(wrapper);
  });

  container.querySelectorAll('.answer-input').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) {
        container.querySelectorAll('.answer-input').forEach(other => {
          if (other !== input) other.checked = false;
        });
      }
    });
  });

  const nextButton = document.getElementById('next-button');
  const isLast = currentQuestionIndex === quizQuestions.length - 1;
  nextButton.textContent = isLast ? 'Показать результат' : 'Следующий вопрос';
}

function nextQuestion() {
  const selected = document.querySelector('#answers-container .answer-input:checked');
  if (!selected) {
    alert('Выберите вариант ответа.');
    return;
  }

  // Сохраняем выбранный ответ, но не проверяем правильность здесь
  userAnswers[currentQuestionIndex] = selected.value;

  currentQuestionIndex++;
  if (currentQuestionIndex < quizQuestions.length) {
    renderQuestion();
  } else {
    finishTest();
  }
}

async function finishTest() {
  const total = quizQuestions.length;

  // Получаем правильные ответы из Supabase только в конце теста
  let correctByQuestion = new Map();
  if (supabaseClient) {
    try {
      correctByQuestion = await loadCorrectAnswersFromSupabase();
    } catch (err) {
      console.error('Не удалось загрузить правильные ответы:', err);
    }
  } else {
    // Резерв: correctAnswers из questions.json
    if (window.correctAnswersByQuestion) {
      correctByQuestion = window.correctAnswersByQuestion;
    }
  }

  // Подсчитываем результат
  let score = 0;
  userAnswers.forEach((userAns, idx) => {
    if (!userAns) return;
    const correct = correctByQuestion.get(quizQuestions[idx].question);
    if (correct && userAns === correct) {
      score++;
    }
  });

  userScore = score;
  const percent = total > 0 ? Math.round(score / total * 100) : 0;

  document.getElementById('result-text').textContent =
    'Ваш результат: ' + score + ' из ' + total + ' (' + percent + '%)';

  await saveResultToSupabase({
    name: userName,
    group: userGroup || '—',
    score: score,
    total: total,
    percent: percent,
    category: selectedCategory
  });

  showPage('results');
}

async function loadCorrectAnswersFromSupabase() {
  if (!supabaseClient) return new Map();

  const questionIds = quizQuestions.map(q => q.id);
  if (questionIds.length === 0) return new Map();

  const { data, error } = await supabaseClient
    .from('test_answers')
    .select('question_id, correct_option_index')
    .in('question_id', questionIds);

  if (error) throw error;

  const map = new Map();
  const idToQuestion = new Map(quizQuestions.map(q => [q.id, q]));

  data.forEach(a => {
    const question = idToQuestion.get(a.question_id);
    if (question && question.answers[a.correct_option_index] !== undefined) {
      map.set(question.question, question.answers[a.correct_option_index]);
    }
  });

  return map;
}

async function saveResultToSupabase(entry) {
  if (!supabaseClient) {
    console.warn('Supabase не настроен. Укажите SUPABASE_URL и SUPABASE_ANON_KEY в config.js.');
    return;
  }
  try {
    const { error } = await supabaseClient.from('test_results').insert([{
      name: entry.name,
      group_name: entry.group,
      score: entry.score,
      total: entry.total,
      percent: entry.percent,
      category: entry.category
    }]);
    if (error) throw error;
  } catch (error) {
    console.error('Ошибка сохранения в Supabase:', error);
  }
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function init() {
  document.getElementById('start-button').addEventListener('click', startTest);
  document.getElementById('next-button').addEventListener('click', nextQuestion);
  document.getElementById('retry-button').addEventListener('click', () => showPage('registration'));

  document.getElementById('clear-name').addEventListener('click', () => {
    document.getElementById('name-input').value = '';
  });
  document.getElementById('clear-group').addEventListener('click', () => {
    document.getElementById('group-input').value = '';
  });

  loadQuestions()
    .then(updateQuestionCount)
    .catch(() => alert('Не удалось загрузить вопросы. Откройте страницу через локальный сервер.'));
}

document.addEventListener('DOMContentLoaded', init);
