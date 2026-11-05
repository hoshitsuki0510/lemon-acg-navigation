// 主题切换功能
const THEME_KEY = 'theme';
const DEFAULT_THEME = 'light'; // 默认浅色模式

function getStoredTheme() {
  return localStorage.getItem(THEME_KEY) || DEFAULT_THEME;
}

function storeTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
}

function applyTheme(theme) {
  const html = document.documentElement;
  if (theme === 'dark') {
    html.setAttribute('data-theme', 'dark');
  } else {
    html.removeAttribute('data-theme');
  }
  
  // 更新按钮文本和图标
  const themeIcon = document.getElementById('theme-icon');
  const themeText = document.getElementById('theme-text');
  if (themeIcon && themeText) {
    if (theme === 'dark') {
      themeIcon.textContent = '☀️';
 
    } else {
      themeIcon.textContent = '🌙';
    
    }
  }
}

// 初始化主题
applyTheme(getStoredTheme());

document.addEventListener('DOMContentLoaded', () => {
  const TAB_LOGIN = 'login';
  const TAB_REGISTER = 'register';
  
  // 主题切换按钮
  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', () => {
      const currentTheme = getStoredTheme();
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      storeTheme(newTheme);
      applyTheme(newTheme);
    });
  }

  const loginForm = document.querySelector('#login-form');
  const registerForm = document.querySelector('#register-form');
  const loginMessage = document.querySelector('[data-message="login"]');
  const registerMessage = document.querySelector('[data-message="register"]');
  const usernameTip = document.querySelector('[data-tip="username"]');
  const tabButtons = Array.from(document.querySelectorAll('.login-tab'));
  const panels = Array.from(document.querySelectorAll('.login-panel'));
  const remember = document.querySelector('#remember');
  const footerYear = document.querySelector('#footer-year');
  const registerUsername = document.querySelector('#register-username');
  const registerPassword = document.querySelector('#register-password');
  const registerConfirm = document.querySelector('#register-confirm');
  const loginSubmitBtn = loginForm?.querySelector('.login-submit');
  const registerSubmitBtn = registerForm?.querySelector('.login-submit');

  const TOKEN_KEY = 'token';
  const USER_KEY = 'user';

  const setMessage = (el, text, state = '') => {
    if (!el) return;
    el.textContent = text;
    if (state) {
      el.setAttribute('data-state', state);
    } else {
      el.removeAttribute('data-state');
    }
  };

  const storeAuth = (token, user, persist = true) => {
    if (!token) return;
    const primary = persist ? localStorage : sessionStorage;
    const secondary = persist ? sessionStorage : localStorage;
    primary.setItem(TOKEN_KEY, token);
    secondary.removeItem(TOKEN_KEY);
    if (user && typeof user === 'object' && Object.keys(user).length) {
      primary.setItem(USER_KEY, JSON.stringify(user));
    } else {
      primary.removeItem(USER_KEY);
    }
    secondary.removeItem(USER_KEY);
  };

  const syncHash = (tab) => {
    if (tab === TAB_REGISTER) {
      if (location.hash !== '#register') {
        location.hash = '#register';
      }
    } else {
      if (location.hash) {
        history.replaceState(null, '', `${location.pathname}${location.search}`);
      }
    }
  };

  const switchTab = (tab, updateHash = true) => {
    if (!tabButtons.length || !panels.length) return;
    tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    panels.forEach((panel) => {
      const isActive = panel.dataset.panel === tab;
      panel.classList.toggle('is-hidden', !isActive);
    });
    if (tab === TAB_REGISTER) {
      registerUsername?.focus();
    } else {
      loginForm?.username?.focus();
    }
    setMessage(loginMessage, '');
    setMessage(registerMessage, '');
    setMessage(usernameTip, '', '');
    if (updateHash) {
      syncHash(tab);
    }
  };

  const handleHashChange = () => {
    const hash = location.hash.replace('#', '');
    if (hash === TAB_REGISTER) {
      switchTab(TAB_REGISTER, false);
    } else {
      switchTab(TAB_LOGIN, false);
    }
  };

  if (footerYear) {
    footerYear.textContent = String(new Date().getFullYear());
  }

  if (tabButtons.length) {
    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab || TAB_LOGIN));
    });
  }

  window.addEventListener('hashchange', handleHashChange);
  handleHashChange();

  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!loginSubmitBtn) return;

      const username = loginForm.username.value.trim();
      const password = loginForm.password.value;

      if (!username || !password) {
        setMessage(loginMessage, '请输入完整的用户名和密码。', 'error');
        return;
      }

      loginSubmitBtn.disabled = true;
      setMessage(loginMessage, '正在登录…', 'info');

      try {
        const { data } = await axios.post('/api/auth/login', { username, password });
        const persist = !remember?.checked;
        storeAuth(data.token, data.user, persist);
        setMessage(loginMessage, '登录成功，正在跳转…', 'success');
        window.location.href = '/index.html';
      } catch (error) {
        const errMsg = error.response?.data?.message || '登录失败，请稍后再试。';
        setMessage(loginMessage, errMsg, 'error');
      } finally {
        loginSubmitBtn.disabled = false;
      }
    });
  }

  let usernameCheckId = 0;
  const checkUsername = async (value) => {
    const username = value.trim();
    if (!username) {
      setMessage(usernameTip, '');
      return;
    }
    if (username.length < 2) {
      setMessage(usernameTip, '用户名至少需要 2 个字符。', 'error');
      return;
    }
    const currentId = ++usernameCheckId;
    setMessage(usernameTip, '正在检查用户名可用性…', 'info');
    try {
      const { data } = await axios.post('/api/auth/check-username', { username });
      if (currentId !== usernameCheckId) return;
      if (data.available) {
        setMessage(usernameTip, '用户名可用。', 'success');
      } else {
        setMessage(usernameTip, '用户名已被占用，请尝试其他名称。', 'error');
      }
    } catch (error) {
      if (currentId !== usernameCheckId) return;
      const msg = error.response?.data?.message || '检查失败，请稍后重试。';
      setMessage(usernameTip, msg, 'error');
    }
  };

  if (registerUsername) {
    registerUsername.addEventListener('blur', (event) => {
      checkUsername(event.target.value);
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!registerSubmitBtn) return;
      const username = registerUsername?.value.trim() || '';
      const password = registerPassword?.value || '';
      const confirm = registerConfirm?.value || '';

      if (!username || !password || !confirm) {
        setMessage(registerMessage, '请完整填写注册信息。', 'error');
        return;
      }
      if (username.length < 2 || username.length > 20) {
        setMessage(registerMessage, '用户名长度需在 2-20 个字符之间。', 'error');
        return;
      }
      if (password.length < 6 || password.length > 64) {
        setMessage(registerMessage, '密码长度需在 6-64 个字符之间。', 'error');
        return;
      }
      if (password !== confirm) {
        setMessage(registerMessage, '两次输入的密码不一致，请重新确认。', 'error');
        return;
      }

      registerSubmitBtn.disabled = true;
      setMessage(registerMessage, '正在注册…', 'info');

      try {
        const { data } = await axios.post('/api/auth/register', { username, password });
        storeAuth(data.token, data.user, true);
        setMessage(registerMessage, '注册成功，正在跳转…', 'success');
        window.location.href = '/index.html';
      } catch (error) {
        const errMsg = error.response?.data?.message || '注册失败，请稍后再试。';
        setMessage(registerMessage, errMsg, 'error');
      } finally {
        registerSubmitBtn.disabled = false;
      }
    });
  }
});

