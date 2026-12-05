// Shared behavior for the existing classic-script pages; no build step required.
(function () {
  'use strict';

  const TOKEN_KEY = 'token';
  const USER_KEY = 'user';

  function getStoredToken(){
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
  }

  function getStoredUser(){
    const active = isTokenPersisted() ? localStorage : sessionStorage;
    if (!active.getItem(TOKEN_KEY)) return {};
    const raw = active.getItem(USER_KEY);
    if(!raw) return {};
    try{
      const user = JSON.parse(raw);
      return user && typeof user === 'object' && !Array.isArray(user) ? user : {};
    }catch{
      return {};
    }
  }

  function storeAuth(token, user = {}, persist = true){
    const primary = persist ? localStorage : sessionStorage;
    const secondary = persist ? sessionStorage : localStorage;
    primary.setItem(TOKEN_KEY, token);
    secondary.removeItem(TOKEN_KEY);

    if(user && Object.keys(user).length){
      primary.setItem(USER_KEY, JSON.stringify(user));
    }else{
      primary.removeItem(USER_KEY);
    }
    secondary.removeItem(USER_KEY);
  }

  function clearStoredAuth(){
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(USER_KEY);
  }

  function isTokenPersisted(){
    return Boolean(localStorage.getItem(TOKEN_KEY));
  }

  function updateStoredUser(user){
    const token = getStoredToken();
    if(!token) return;
    storeAuth(token, user, isTokenPersisted());
  }

  function auth(){
    const token = getStoredToken();
    return { headers: token ? { Authorization: `Bearer ${token}` } : {} };
  }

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
  }

  function normalizeProfileField(value){
    if(typeof value === 'string'){
      return value;
    }
    if(value == null){
      return '';
    }
    return String(value);
  }

  function openExternal(url) {
    let target;
    try { target = new URL(url); } catch { return; }
    if (target.protocol === 'https:' || target.protocol === 'http:') {
      window.open(target.href, '_blank', 'noopener,noreferrer');
    }
  }

  async function fetchMe() {
    const token = this.state.token;
    try {
      const { data } = await axios.get('/api/auth/me', auth());
      if (token && token === this.state.token && token === getStoredToken() && data) this.applyUserUpdate(data);
      return data;
    } catch (err) {
      if (token === this.state.token && err.response?.status !== 401) this.showToast('个人资料加载失败', 'error');
    }
  }

  function formatDate(dateLike){
    if(!dateLike) return '--';
    const d = new Date(dateLike);
    if(Number.isNaN(d.getTime())) return '--';
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function normalizeReplies(list, parentUser = null){
    if(!Array.isArray(list)) return [];
    return list.map(r => {
      const current = {
        ...r,
        parentUser: parentUser || null
      };
      current.children = normalizeReplies(r.children || [], current.user || parentUser);
      return current;
    });
  }
  function findReplyById(list, id){
    if(!Array.isArray(list)) return null;
    for(const r of list){
      if(r.id === id) return r;
      const found = findReplyById(r.children || [], id);
      if(found) return found;
    }
    return null;
  }
  function removeReplyById(list, id){
    if(!Array.isArray(list)) return false;
    for(let i=0; i<list.length; i++){
      const r = list[i];
      if(r.id === id){
        list.splice(i, 1);
        return true;
      }
      if(removeReplyById(r.children || [], id)){
        return true;
      }
    }
    return false;
  }

  function installAuthRedirect({ loginUrl = 'login.html', reloadOnLoginPage = true } = {}) {
    let hasAuthRedirect = false;
    return axios.interceptors.response.use(
      (response) => response,
      (error) => {
        const request = error?.config;
        const sent = request?.headers?.Authorization;
        if (error?.response?.status === 401 && !hasAuthRedirect &&
            request?.url !== '/api/auth/login' && (!sent || sent === 'Bearer ' + getStoredToken())) {
          hasAuthRedirect = true;
          clearStoredAuth();
          if (reloadOnLoginPage && window.location.pathname.includes('login')) {
            window.location.reload();
          } else {
            window.location.href = loginUrl;
          }
        }
        return Promise.reject(error);
      }
    );
  }

  window.LemonShared = {
    getStoredToken, getStoredUser, storeAuth, clearStoredAuth,
    isTokenPersisted, updateStoredUser, auth,
    getStoredTheme, storeTheme, applyTheme, normalizeProfileField,
    formatDate, normalizeReplies, findReplyById, removeReplyById,
    installAuthRedirect, openExternal, fetchMe
  };
})();
