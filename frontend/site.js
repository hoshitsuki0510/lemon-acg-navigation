const API = {
  sites: (params = {}) => axios.get(`/api/sites`, { params }),
  siteDetail: (id) => axios.get(`/api/sites/${id}`),
  siteReviews: (id) => axios.get(`/api/sites/${id}/reviews`),
  addReview: (id, payload) => axios.post(`/api/sites/${id}/reviews`, payload, auth()),
  delReview: (siteId, reviewId) => axios.delete(`/api/sites/${siteId}/reviews/${reviewId}`, auth()),
  favorites: () => axios.get(`/api/sites/favorites`, auth()),
  addFav: (siteId) => axios.post(`/api/sites/favorites`, { siteId }, auth()),
  delFav: (siteId) => axios.delete(`/api/sites/favorites/${siteId}`, auth()),
  login: (username, password) => axios.post(`/api/auth/login`, { username, password }),
  register: (username, password) => axios.post(`/api/auth/register`, { username, password }),
  me: () => axios.get(`/api/auth/me`, auth()),
  userProfile: (id) => axios.get(`/api/users/${id}`)
};

let hasAuthRedirect = false;
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401 && !hasAuthRedirect) {
      hasAuthRedirect = true;
      clearStoredAuth();
      if (!window.location.pathname.includes('login')) {
        window.location.href = 'login.html';
      } else {
        window.location.reload();
      }
    }
    return Promise.reject(error);
  }
);

const TOKEN_KEY = 'token';
const USER_KEY = 'user';
const THEME_KEY = 'theme';
const DEFAULT_THEME = 'light';

function getStoredToken(){
  return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || '';
}

function getStoredUser(){
  const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  if(!raw) return {};
  try{
    return JSON.parse(raw);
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

function buildProfileFromUser(user = {}){
  return {
    username: normalizeProfileField(user.username),
    avatarUrl: normalizeProfileField(user.avatarUrl),
    signature: normalizeProfileField(user.signature),
    role: user.role
  };
}

const storedUser = getStoredUser() || {};

applyTheme(getStoredTheme());

new Vue({
  el: '#siteApp',
  data: {
    placeholderLogo: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2272%22 height=%2272%22><rect width=%2272%22 height=%2272%22 fill=%23222%22/><text x=%2236%22 y=%2239%22 fill=%23aaa%22 font-size=%2212%22 text-anchor=%22middle%22>LOGO</text></svg>',
    placeholderAvatar: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22120%22 height=%22120%22><circle cx=%2260%22 cy=%2260%22 r=%2260%22 fill=%22%23f3f3f3%22/><text x=%2260%22 y=%2268%22 font-size=%2224%22 fill=%22%23c4c4c4%22 text-anchor=%22middle%22>ME</text></svg>',
    ui: {
      loading: true,
      message: '',
      toast: { show: false, message: '', type: 'success' },
      searchQuery: '',
      showDrawer: false,
      reviewsExpanded: false
    },
    state: { token: getStoredToken(), user: { ...storedUser } },
    siteDetail: {
      site: null,
      reviews: [],
      newReview: { rating: 5, content: '' },
      message: '',
      reviewTarget: null
    },
    profile: buildProfileFromUser(storedUser),
    theme: getStoredTheme()
  },
  created(){
    this.loadData();
    if(this.state.token){
      this.fetchMe();
    }
    applyTheme(this.theme);
  },
  computed:{
    isDarkMode(){
      return this.theme === 'dark';
    },
    activeCategoryLabel(){
      return '全部';
    },
    isAdmin(){
      return (this.state?.user?.role || '') === 'admin';
    },
    userAvatar(){
      const avatar = this.state?.user?.avatarUrl;
      if (!avatar || typeof avatar !== 'string' || !avatar.trim()) {
        return this.placeholderAvatar;
      }
      if (avatar.startsWith('http')) {
        return avatar;
      }
      return avatar;
    },
    visibleReviews(){
      if (!this.siteDetail.reviews || !this.siteDetail.reviews.length) return [];
      if (this.ui.reviewsExpanded || this.siteDetail.reviews.length <= 5) {
        return this.siteDetail.reviews;
      }
      return this.siteDetail.reviews.slice(0, 5);
    }
  },
  methods:{
    parseSiteId(){
      const params = new URLSearchParams(window.location.search);
      return Number(params.get('id') || 0);
    },
    async loadData(){
      const id = this.parseSiteId();
      if(!id){
        this.ui.loading = false;
        this.ui.message = '未找到站点 ID';
        return;
      }
      this.ui.loading = true;
      this.ui.message = '';
      this.ui.reviewsExpanded = false;
      this.siteDetail.site = null;
      this.siteDetail.reviews = [];
      try{
        const [{ data: detail }, { data: reviews }] = await Promise.all([
          API.siteDetail(id),
          API.siteReviews(id)
        ]);
        this.siteDetail.site = detail;
        this.siteDetail.reviews = this.normalizeReplies(reviews || []);
      }catch(e){
        this.ui.message = e?.response?.data?.message || '站点详情加载失败';
      }finally{
        this.ui.loading = false;
      }
    },
    formatDate(dateLike){
      if(!dateLike) return '--';
      const d = new Date(dateLike);
      if(Number.isNaN(d.getTime())) return '--';
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    openExternal(url){
      if(!url) return;
      window.open(url, '_blank', 'noopener');
    },
    getUserAvatar(avatar){
      if(!avatar) return this.placeholderAvatar;
      if(typeof avatar === 'string' && avatar.startsWith('http')) return avatar;
      return avatar;
    },
    getLogoSrc(logoUrl) {
      if (!logoUrl) {
        return this.placeholderLogo;
      }
      if (logoUrl.startsWith('http')) {
        return logoUrl;
      }
      return logoUrl;
    },
    handleLogoError(event){
      if(event?.target){
        event.target.src = this.placeholderLogo;
      }
    },
    handleUserAvatarError(event){
      if(event?.target){
        event.target.src = this.placeholderAvatar;
      }
    },
    async addFav(id){
      try{
        await API.addFav(id);
        this.showToast('已加入收藏', 'success');
      }catch(e){
        this.showToast(e.response?.data?.message || '加入收藏失败', 'error');
      }
    },
    async submitReview(){
      if(!this.state.token){
        this.showToast('请先登录', 'error');
        return;
      }
      if(!this.siteDetail?.site?.id) return;
      const parentId = this.siteDetail.reviewTarget?.id || null;
      const rating = parentId ? null : Number(this.siteDetail.newReview.rating || 0);
      const content = (this.siteDetail.newReview.content || '').trim();
      if(!content){
        this.siteDetail.message = '请输入评论内容';
        return;
      }
      if(!parentId && (rating < 1 || rating > 5)){
        this.siteDetail.message = '请输入 1-5 分的评分';
        return;
      }
      try{
        const payload = parentId ? { content, parentId } : { rating, content };
        const { data } = await API.addReview(this.siteDetail.site.id, payload);
        const newReview = { ...data, children: [] };
        if(parentId){
          const parent = this.findReplyById(this.siteDetail.reviews || [], parentId);
          if(parent){
            if(!Array.isArray(parent.children)){
              this.$set(parent, 'children', []);
            }
            parent.children.push(newReview);
          }else{
            this.siteDetail.reviews.unshift(newReview);
          }
          this.siteDetail.message = '回复已发送';
          this.showToast('回复已发送', 'success');
        }else{
          this.siteDetail.reviews.unshift(newReview);
          this.siteDetail.message = '已提交';
          this.showToast('评分已提交', 'success');
        }
        this.siteDetail.newReview.content = '';
        this.siteDetail.reviewTarget = null;
        this.scrollToLatest();
      }catch(e){
        this.siteDetail.message = e.response?.data?.message || '提交失败';
        this.showToast(this.siteDetail.message, 'error');
      }
    },
    async deleteReview(review){
      if(!review || !this.siteDetail?.site?.id) return;
      try{
        await API.delReview(this.siteDetail.site.id, review.id);
        this.removeReplyById(this.siteDetail.reviews || [], review.id);
        this.showToast('评论已删除', 'success');
      }catch(e){
        this.showToast(e.response?.data?.message || '删除失败', 'error');
      }
    },
    setReviewTarget(review){
      if(!review) return;
      const targetId = review.parentId || review.parent_review_id || review.id;
      const username = (review.user && review.user.username) || '用户';
      this.siteDetail.reviewTarget = { id: targetId, username };
      this.siteDetail.message = '';
      this.scrollToForm();
    },
    clearReviewTarget(){
      this.siteDetail.reviewTarget = null;
    },
    normalizeReplies(list, parentUser = null){
      if(!Array.isArray(list)) return [];
      return list.map(r => {
        const current = {
          ...r,
          parentUser: parentUser || null
        };
        current.children = this.normalizeReplies(r.children || [], current.user || parentUser);
        return current;
      });
    },
    findReplyById(list, id){
      if(!Array.isArray(list)) return null;
      for(const r of list){
        if(r.id === id) return r;
        const found = this.findReplyById(r.children || [], id);
        if(found) return found;
      }
      return null;
    },
    removeReplyById(list, id){
      if(!Array.isArray(list)) return false;
      for(let i=0; i<list.length; i++){
        const r = list[i];
        if(r.id === id){
          list.splice(i, 1);
          return true;
        }
        if(this.removeReplyById(r.children || [], id)){
          return true;
        }
      }
      return false;
    },
    async fetchMe(){
      const { data } = await API.me();
      if(data){
        this.applyUserUpdate(data);
      }else{
        this.state.user = {};
        if(this.state.token){
          updateStoredUser(this.state.user);
        }
        this.resetProfileForm();
      }
      return data;
    },
    resetProfileForm(){
      const source = this.state?.user || {};
      this.profile = buildProfileFromUser(source);
    },
    applyUserUpdate(user = {}){
      if(!user || typeof user !== 'object'){
        return;
      }
      if(!this.profile){
        this.profile = buildProfileFromUser({});
      }
      const hasProp = key => Object.prototype.hasOwnProperty.call(user, key);
      const normalized = buildProfileFromUser(user);
      const nextUser = { ...(this.state.user || {}) };
      if(hasProp('id')){
        nextUser.id = user.id;
      }
      if(hasProp('username')){
        nextUser.username = normalized.username;
        this.profile.username = normalized.username;
      }
      if(hasProp('avatarUrl')){
        nextUser.avatarUrl = normalized.avatarUrl;
        this.profile.avatarUrl = normalized.avatarUrl;
      }
      if(hasProp('signature')){
        nextUser.signature = normalized.signature;
        this.profile.signature = normalized.signature;
      }
      if(hasProp('role')){
        nextUser.role = user.role;
      }
      this.state.user = nextUser;
      if(this.state.token){
        updateStoredUser(this.state.user);
      }
    },
    logout(){
      this.state.token='';
      this.state.user={};
      clearStoredAuth();
      this.resetProfileForm();
    },
    openLoginPage(){
      window.location.href='login.html';
    },
    openRegisterPage(){
      window.location.href='login.html#register';
    },
    openProfile(){
      this.goHome();
    },
    openUserProfile(user){
      const hasUser = user && (user.id || user.username);
      if(!hasUser) return;
      this.showToast('请返回首页查看用户资料', 'error');
    },
    goHome(){
      window.location.href = 'index.html';
    },
    scrollToForm(){
      const el = document.querySelector('#review-form');
      if(el){
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    scrollToLatest(){
      this.$nextTick(() => {
        const items = this.$el.querySelectorAll('.review-item:last-of-type');
        const target = items[items.length - 1];
        if(target){
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    },
    showToast(message, type = 'success'){
      this.ui.toast = { show: true, message, type };
      setTimeout(() => {
        this.ui.toast.show = false;
      }, 3000);
    },
    toggleTheme() {
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      storeTheme(this.theme);
      applyTheme(this.theme);
    },
    toggleReviewsExpanded(){
      this.ui.reviewsExpanded = !this.ui.reviewsExpanded;
    }
  }
});

