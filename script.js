// ============================================================================
// ЗАЩИТА И ИНИЦИАЛИЗАЦИЯ
// ============================================================================

let SUPABASE_URL = '';
let SUPABASE_ANON_KEY = '';
let supabaseClient = null;

async function initSupabase() {
  if (window.APP_CONFIG) {
    SUPABASE_URL = window.APP_CONFIG.SUPABASE_URL || '';
    SUPABASE_ANON_KEY = window.APP_CONFIG.SUPABASE_ANON_KEY || '';
  }

  if (SUPABASE_URL.endsWith('/rest/v1')) {
    SUPABASE_URL = SUPABASE_URL.replace(/\/rest\/v1$/, '');
  }

  if (window.supabase && SUPABASE_URL && SUPABASE_ANON_KEY && !SUPABASE_URL.includes('ВАШ')) {
    try {
      supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
      console.log('✅ Supabase клиент инициализирован');
    } catch (err) {
      console.error('❌ Ошибка инициализации Supabase:', err.message);
    }
  } else {
    console.warn('⚠️ Supabase не настроен. Проверьте config.js.');
  }
}

const ANSWER_LETTERS = ['а', 'б', 'в', 'г', 'д', 'е'];

let allQuestions = null;
let quizQuestions = [];
let currentQuestionIndex = 0;
let userName = '';
let userGroup = '';
let selectedCategories = [];
let userAnswers = []; // массивы выбранных индексов ответов по каждому вопросу
let correctAnswersMap = new Map(); // question_id -> [correct_indices] (только для fallback)

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
  document.getElementById(pageId).classList.add('active');
}

async function loadQuestions() {
  console.log('🔄 Начало загрузки вопросов...');

  if (supabaseClient) {
    try {
      await loadQuestionsFromSupabase();
      const total = Object.values(allQuestions || {}).reduce((sum, cat) => sum + cat.length, 0);
      console.log('📥 Загружено вопросов из Supabase:', total);
      if (total > 0) {
        return;
      }
    } catch (err) {
      console.warn('⚠️ Загрузка из Supabase не удалась:', err.message);
    }
  }

  try {
    const response = await fetch('questions.json');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    allQuestions = await response.json();
    console.log('📥 Загружено вопросов из questions.json');

    // Загружаем правильные ответы из questions.json в отдельную Map
    if (allQuestions.correctAnswers) {
      for (const cat of Object.keys(allQuestions.correctAnswers)) {
        const catQuestions = allQuestions[cat] || [];
        const catAnswers = allQuestions.correctAnswers[cat] || [];
        catQuestions.forEach((q, i) => {
          if (catAnswers[i]) {
            correctAnswersMap.set(q.question, catAnswers[i]);
          }
        });
      }
    }
  } catch (err) {
    console.error('❌ Не удалось загрузить вопросы:', err.message);
    alert('Не удалось загрузить вопросы. Проверьте подключение к интернету и настройки Supabase.');
    throw err;
  }
}

async function loadQuestionsFromSupabase() {
  if (!supabaseClient) throw new Error('Supabase клиент не инициализирован');

  console.log('🔄 Запрос вопросов из Supabase...');

  const { data, error } = await supabaseClient
    .from('test_questions')
    .select('id, category, question_text, answers, image_url, is_multi')
    .order('id');

  if (error) throw error;

  console.log('📥 Получено строк из test_questions:', data?.length || 0);

  const byCategory = {
    basic_math: [],
    intermediate_math: [],
    advanced_math: [],
    logic_tasks: []
  };

  data.forEach(q => {
    const cat = byCategory[q.category] || byCategory.basic_math;
    cat.push({
      id: q.id,
      question: q.question_text,
      answers: q.answers || [],
      Image: q.image_url || '',
      isMulti: q.is_multi || false
    });
  });

  allQuestions = byCategory;
  console.log('📊 Вопросы по категориям:', Object.entries(byCategory).map(([k, v]) => `${k}: ${v.length}`).join(', '));
}

function getSelectedCategoriesFromUI() {
  const checkboxes = document.querySelectorAll('.theme-radio:checked');
  return Array.from(checkboxes).map(cb => cb.value);
}

function getSelectedQuestions() {
  if (!allQuestions) return [];
  const selected = getSelectedCategoriesFromUI();
  const categoriesToUse = selected.length > 0 ? selected : ['basic_math'];

  const result = [];
  if (categoriesToUse.includes('basic_math') && allQuestions.basic_math) result.push(...allQuestions.basic_math);
  if (categoriesToUse.includes('intermediate_math') && allQuestions.intermediate_math) result.push(...allQuestions.intermediate_math);
  if (categoriesToUse.includes('advanced_math') && allQuestions.advanced_math) result.push(...allQuestions.advanced_math);
  if (categoriesToUse.includes('logic_tasks') && allQuestions.logic_tasks) result.push(...allQuestions.logic_tasks);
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

  selectedCategories = getSelectedCategoriesFromUI();
  if (selectedCategories.length === 0) {
    alert('Выберите хотя бы одну тему.');
    return;
  }

  quizQuestions = getSelectedQuestions();
  if (quizQuestions.length === 0) {
    alert('Нет доступных вопросов по выбранным темам.');
    return;
  }

  // Рандомизируем порядок вопросов
  quizQuestions = shuffleArray([...quizQuestions]);

  currentQuestionIndex = 0;
  userAnswers = new Array(quizQuestions.length).fill(null).map(() => []);

  showPage('test');
  renderQuestion();
}

function shuffleArray(array) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

function renderQuestion() {
  const question = quizQuestions[currentQuestionIndex];
  const isMulti = question.isMulti;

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

  const savedSelections = userAnswers[currentQuestionIndex] || [];

  const answersWithIndices = question.answers.map((answer, index) => ({ answer, index }));
  const shuffledAnswers = shuffleArray([...answersWithIndices]);

  shuffledAnswers.forEach(({ answer, index }, newIndex) => {
    const wrapper = document.createElement('div');
    wrapper.className = 'checkbox-button-container';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'btn-check-input answer-input';
    input.value = index;
    input.id = 'answer-' + Math.random().toString(36).slice(2);

    if (savedSelections.includes(index)) {
      input.checked = true;
    }

    const label = document.createElement('label');
    label.className = 'btn-check-label';
    label.htmlFor = input.id;
    label.textContent = ANSWER_LETTERS[newIndex] + ') ' + answer;

    wrapper.appendChild(input);
    wrapper.appendChild(label);
    container.appendChild(wrapper);
  });

  container.querySelectorAll('.answer-input').forEach(input => {
    input.addEventListener('change', () => {
      const idx = parseInt(input.value, 10);
      if (!isMulti && input.checked) {
        container.querySelectorAll('.answer-input').forEach(other => {
          if (other !== input) other.checked = false;
        });
      }

      const checkedInputs = Array.from(container.querySelectorAll('.answer-input:checked'));
      userAnswers[currentQuestionIndex] = checkedInputs.map(i => parseInt(i.value, 10));
    });
  });

  const nextButton = document.getElementById('next-button');
  const isLast = currentQuestionIndex === quizQuestions.length - 1;
  nextButton.textContent = isLast ? 'Показать результат' : 'Следующий вопрос';
}

function nextQuestion() {
  const currentSelection = userAnswers[currentQuestionIndex] || [];
  if (currentSelection.length === 0) {
    alert('Выберите хотя бы один вариант ответа.');
    return;
  }

  currentQuestionIndex++;
  if (currentQuestionIndex < quizQuestions.length) {
    renderQuestion();
  } else {
    finishTest();
  }
}

async function finishTest() {
  const total = quizQuestions.length;
  let score = 0;
  let percent = 0;

  const submissions = quizQuestions.map((q, idx) => ({
    question_id: q.id || idx,
    selected_indices: userAnswers[idx] || []
  }));

  const categoryString = selectedCategories.join(', ');

  console.log('🏁 Завершение теста. Отправка результатов...');
  console.log('📤 Ответы пользователя:', userAnswers);

  if (supabaseClient) {
    try {
      const { data, error } = await supabaseClient.rpc('verify_test_submission', {
        p_name: userName,
        p_group: userGroup || '—',
        p_category: categoryString,
        p_submissions: submissions
      });

      if (error) throw error;

      score = data.score;
      percent = data.percent;
      console.log('✅ Результат от Supabase:', data);
    } catch (err) {
      console.error('❌ Ошибка проверки результатов через Supabase:', err.message);
      score = fallbackLocalEvaluation();
      percent = total > 0 ? Math.round((score / total) * 100) : 0;
      console.log('🔄 Использован локальный расчёт:', score);
    }
  } else {
    score = fallbackLocalEvaluation();
    percent = total > 0 ? Math.round((score / total) * 100) : 0;
    console.log('🔄 Локальный расчёт (без Supabase):', score);
  }

  document.getElementById('result-text').textContent =
    'Ваш результат: ' + score + ' из ' + total + ' (' + percent + '%)';

  showPage('results');
}

function fallbackLocalEvaluation() {
  let score = 0;

  quizQuestions.forEach((q, qIdx) => {
    const userSelected = userAnswers[qIdx] || [];
    const correctIndices = correctAnswersMap.get(q.question) || [];

    console.log(`❓ Вопрос ${qIdx + 1}: "${q.question}"`);
    console.log(`   ✅ Правильные индексы:`, correctIndices);
    console.log(`   👤 Ответ пользователя:`, userSelected);

    const uSet = new Set(userSelected);
    const cSet = new Set(correctIndices);

    const isCorrect = uSet.size === cSet.size && [...uSet].every(x => cSet.has(x));
    console.log(`   ${isCorrect ? '✅ ВЕРНО' : '❌ НЕВЕРНО'}`);

    if (isCorrect) {
      score++;
    }
  });

  return score;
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

  document.querySelectorAll('.theme-radio').forEach(cb => {
    cb.addEventListener('change', updateQuestionCount);
  });

  initSupabase()
    .then(() => loadQuestions())
    .then(updateQuestionCount)
    .catch(err => {
      console.error('❌ Ошибка инициализации:', err);
    });
}

document.addEventListener('DOMContentLoaded', init);
