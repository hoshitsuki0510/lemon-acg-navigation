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
  saveMe: (data) => axios.put(`/api/auth/me`, data, auth()),
  uploadAvatar: (formData) => {
    const config = auth();
    const headers = { ...(config.headers || {}), 'Content-Type': 'multipart/form-data' };
    return axios.post(`/api/auth/avatar`, formData, { ...config, headers });
  },
  topics: () => axios.get(`/api/topics`),
  topicDetail: (id) => axios.get(`/api/topics/${id}`),
  createTopic: (payload) => axios.post(`/api/topics`, payload, auth()),
  replyTopic: (id, payload) => axios.post(`/api/topics/${id}/replies`, payload, auth()),
  deleteTopic: (id) => axios.delete(`/api/topics/${id}`, auth()),
  deleteReply: (topicId, replyId) => axios.delete(`/api/topics/${topicId}/replies/${replyId}`, auth()),
  userProfile: (id) => axios.get(`/api/users/${id}`)
};

// 全局 401 处理：清空本地登录信息并跳转登录页
let hasAuthRedirect = false;
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401 && !hasAuthRedirect) {
      hasAuthRedirect = true;
      clearStoredAuth();
      // 避免在登录页循环跳转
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

// 初始化主题
applyTheme(getStoredTheme());

const storedUser = getStoredUser() || {};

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
    signature: normalizeProfileField(user.signature)
  };
}

const CATEGORY_LABELS = {
  wiki: '百科',
  source: '资源',
  forum: '论坛',
  news: '新番表'
};

new Vue({
  el: '#app',
  data: {
    placeholderLogo: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2272%22 height=%2272%22><rect width=%2272%22 height=%2272%22 fill=%23222%22/><text x=%2236%22 y=%2239%22 fill=%23aaa%22 font-size=%2212%22 text-anchor=%22middle%22>LOGO</text></svg>',
    placeholderAvatar: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22120%22 height=%22120%22><circle cx=%2260%22 cy=%2260%22 r=%2260%22 fill=%22%23f3f3f3%22/><text x=%2260%22 y=%2268%22 font-size=%2224%22 fill=%22%23c4c4c4%22 text-anchor=%22middle%22>ME</text></svg>',
    ui: {
      showProfile: false,
      showFavorites: false,
      showDrawer: false,
      msg: '',
      searchQuery: '',
      activeCategory: '',
      toast: { show: false, message: '', type: 'success' },
      avatarMsg: '',
      loadingCategory: false,
      categoryError: '',
      showSiteDialog: false,
      showTopicDialog: false,
      showUserProfile: false
    },
    state: { token: getStoredToken(), user: { ...storedUser } },
    sites: [],
    sitesRequestId: 0,
    favorites: [],
    auth: { username: '', password: '', remember: true, loading: false, message: '', messageState: '' },
    profile: buildProfileFromUser(storedUser),
    uploadingAvatar: false,
    profileSaving: false,
    sliderTimer: null,
    sliderContext: null,
    sliderCurrent: 0,
    theme: getStoredTheme(),
    categoryLabels: CATEGORY_LABELS,
    siteDetail: {
      loading: false,
      site: null,
      reviews: [],
      newReview: { rating: 5, content: '' },
      message: '',
      reviewTarget: null
    },
    topics: [],
    topicsLoading: false,
    newTopic: { title: '', content: '' },
    topicsMsg: '',
    topicDialog: {
      loading: false,
      topic: null,
      replyContent: '',
      message: '',
      replyTarget: null
    },
    publicProfile: { loading: false, data: null, message: '' }
  },
  created(){
    this.fetchSites();
    if(this.state.token){
      this.fetchMe();
      this.fetchFavorites();
    }
    this.fetchTopics();
    applyTheme(this.theme);
  },
  mounted(){
    const footerYear = document.querySelector('#footer-year');
    if(footerYear) footerYear.textContent = String(new Date().getFullYear());
    this.initSlider();
  },
  beforeDestroy(){
    this.teardownSlider();
  },
  watch:{
    'ui.showProfile'(visible){
      if(visible){
        this.resetProfileForm();
      }else{
        this.ui.avatarMsg = '';
      }
    }
  },
  computed:{
    isDarkMode(){
      return this.theme === 'dark';
    },
    isAdmin(){
      return (this.state?.user?.role || '') === 'admin';
    },
    userRoleLabel(){
      return (this.state?.user?.role || '') === 'admin' ? '管理员' : '用户';
    },
    categoryOptions(){
      const defined = Object.entries(this.categoryLabels).map(([value, label]) => ({ value, label }));
      const extras = [];
      const seen = new Set(Object.keys(this.categoryLabels));
      (this.sites || []).forEach(site => {
        const cat = site.category;
        if(!cat || seen.has(cat)) return;
        seen.add(cat);
        extras.push({ value: cat, label: cat });
      });
      return [{ value: '', label: '全部' }, ...defined, ...extras];
    },
    activeCategoryLabel(){
      const match = this.categoryOptions.find(opt => opt.value === this.ui.activeCategory);
      return match ? match.label : '全部';
    },
    publicTopics(){
      const list = this.publicProfile?.data?.topics;
      return Array.isArray(list) ? list : [];
    },
    filteredSites(){
      const list = Array.isArray(this.sites) ? this.sites : [];
      const q = (this.ui.searchQuery || '').trim().toLowerCase();
      const category = (this.ui.activeCategory || '').trim().toLowerCase();
      const seen = new Set();
      const filtered = list.filter(s => {
        const matchesCategory = !category || String(s.category || '').toLowerCase() === category;
        if(!matchesCategory) return false;
        if(!q) return true;
        const name = (s.name || '').toLowerCase();
        const alias = (s.alias || '').toLowerCase();
        const url = (s.url || '').toLowerCase();
        const desc = (s.description || '').toLowerCase();
        return name.includes(q) || alias.includes(q) || url.includes(q) || desc.includes(q);
      });
      return filtered.filter(site => {
        const key = (site.url || site.name || '').toLowerCase();
        if(!key) return true;
        if(seen.has(key)) return false;
        seen.add(key);
        return true;
      });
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
    }
  },
  methods:{
    formatDate(dateLike){
      if(!dateLike) return '--';
      const d = new Date(dateLike);
      if(Number.isNaN(d.getTime())) return '--';
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    },
    getUserAvatar(avatar){
      if(!avatar) return this.placeholderAvatar;
      if(typeof avatar === 'string' && avatar.startsWith('http')) return avatar;
      return avatar;
    },
    openProfile(){
      this.resetProfileForm();
      this.ui.showProfile = true;
    },
    openTopicsPage(){
      window.location.href = 'topics.html';
    },
    goHome(){
      window.location.href = 'index.html';
    },
    goTopicsList(){
      this.ui.showTopicDialog = false;
      this.topicDialog.topic = null;
      this.topicDialog.replyContent = '';
      this.topicDialog.message = '';
      this.topicDialog.replyTarget = null;
    },
    resetProfileForm(){
      const source = this.state?.user || {};
      this.profile = buildProfileFromUser(source);
      this.ui.avatarMsg = '';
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
    prepareProfilePayload(){
      return {
        username: normalizeProfileField(this.profile.username),
        avatarUrl: normalizeProfileField(this.profile.avatarUrl),
        signature: normalizeProfileField(this.profile.signature)
      };
    },
    handleUserAvatarError(event){
      if(event?.target){
        event.target.src = this.placeholderAvatar;
      }
    },
    async fetchSites(category = this.ui.activeCategory){
      const params = {};
      const cat = (category || '').trim();
      if(cat) params.category = cat;

      const requestId = ++this.sitesRequestId;
      this.ui.categoryError = '';
      this.ui.loadingCategory = true;
      try{
        const { data } = await API.sites(Object.keys(params).length ? params : undefined);
        if(requestId === this.sitesRequestId){
          this.sites = Array.isArray(data) ? data : [];
        }
      }catch(e){
        if(requestId === this.sitesRequestId){
          this.sites = [];
          this.ui.categoryError = e?.response?.data?.message || '分类数据加载失败';
        }
      }finally{
        if(requestId === this.sitesRequestId){
          this.ui.loadingCategory = false;
        }
      }
    },
    setCategory(category){
      if(this.ui.activeCategory === category && !this.ui.categoryError) return;
      this.ui.activeCategory = category;
      this.fetchSites(category);
    },
    async fetchFavorites(){
      if(!this.state.token) return;
      const { data } = await API.favorites();
      this.favorites = data;
    },
    async addFav(id){
      try{ 
        await API.addFav(id); 
        this.showToast('已加入收藏', 'success');
        this.fetchFavorites(); 
      }
      catch(e){ 
        this.showToast(e.response?.data?.message || '加入收藏失败', 'error');
      }
    },
    showToast(message, type = 'success'){
      this.ui.toast = { show: true, message, type };
      setTimeout(() => {
        this.ui.toast.show = false;
      }, 3000);
    },
    async removeFav(id){
      await API.delFav(id); this.fetchFavorites();
    },
    async openSiteDetail(site){
      if(!site || !site.id) return;
      window.location.href = `site.html?id=${site.id}`;
    },
    openExternal(url){
      if(!url) return;
      window.open(url, '_blank', 'noopener');
    },
    getSiteStyle(site){
      const logo = (site && site.logoUrl) || this.placeholderLogo;
      const safeLogo = typeof logo === 'string' ? logo.replace(/"/g, '\\"') : '';
      return {
        backgroundImage: `url("${safeLogo}")`
      };
    },
    openLoginPage(){
      console.log('============')
      window.location.href='login.html';
    },
    openRegisterPage(){
      window.location.href='login.html#register';
    },
    async login(){
      const username = (this.auth.username || '').trim();
      const password = this.auth.password || '';
      this.auth.messageState = '';
      if(!username || !password){
        this.auth.message = '请输入用户名和密码。';
        this.auth.messageState = 'error';
        return;
      }

      this.auth.loading = true;
      this.auth.message = '正在登录…';
      this.auth.messageState = 'info';
      try{
        const { data } = await API.login(username, password);
        const persist = this.auth.remember !== false;
        storeAuth(data.token, data.user, persist);
        this.state.token = data.token;
        this.applyUserUpdate(data.user || {});
        this.auth.message = '登录成功，欢迎回来！';
        this.auth.messageState = 'success';
        this.auth.password = '';
        this.fetchFavorites();
      }catch(e){
        this.auth.message = e.response?.data?.message || '登录失败，请稍后再试。';
        this.auth.messageState = 'error';
      }finally{
        this.auth.loading = false;
      }
    },
    async register(){
      try{
        const { data } = await API.register(this.auth.username, this.auth.password);
        storeAuth(data.token, data.user, true);
        this.state.token = data.token;
        this.applyUserUpdate(data.user || {});
      }catch(e){ this.ui.msg = e.response?.data?.message || '注册失败'; }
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
    async saveProfile(){
      if(this.profileSaving) return;
      this.profileSaving = true;
      this.ui.msg = '';
      try{
        const payload = this.prepareProfilePayload();
        const { data } = await API.saveMe(payload);
        if(data?.user){
          this.applyUserUpdate(data.user);
        }else{
          await this.fetchMe();
        }
        this.ui.msg='资料已保存';
        this.showToast('资料已保存', 'success');
      }catch(e){
        const message = e.response?.data?.message || '保存失败';
        this.ui.msg = message;
        this.showToast(message, 'error');
      }finally{
        this.profileSaving = false;
      }
    },
    logout(){
      this.state.token='';
      this.state.user={};
      this.favorites=[];
      clearStoredAuth();
      this.auth.password='';
      this.auth.loading=false;
      this.auth.message='';
      this.auth.messageState='';
      this.resetProfileForm();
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
            // 如果未找到父节点，放到顶部避免丢失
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
        // 确保弹窗保持打开状态
        this.ui.showSiteDialog = true;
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
    },
    clearReviewTarget(){
      this.siteDetail.reviewTarget = null;
    },
    async fetchTopics(){
      this.topicsLoading = true;
      this.topicsMsg = '';
      try{
        const { data } = await API.topics();
        this.topics = Array.isArray(data) ? data : [];
      }catch(e){
        this.topicsMsg = e.response?.data?.message || '话题加载失败';
      }finally{
        this.topicsLoading = false;
      }
    },
    async createTopic(){
      if(!this.state.token){
        this.showToast('请先登录', 'error');
        return;
      }
      const title = (this.newTopic.title || '').trim();
      const content = (this.newTopic.content || '').trim();
      if(!title || !content){
        this.topicsMsg = '请填写标题和内容';
        return;
      }
      try{
        const { data } = await API.createTopic({ title, content });
        this.topics.unshift(data);
        this.newTopic = { title: '', content: '' };
        this.topicsMsg = '已发布';
        this.showToast('话题已发布', 'success');
      }catch(e){
        this.topicsMsg = e.response?.data?.message || '发布失败';
        this.showToast(this.topicsMsg, 'error');
      }
    },
    async deleteTopic(topic){
      if(!this.isAdmin){
        this.showToast('需要管理员权限', 'error');
        return;
      }
      const id = typeof topic === 'number' ? topic : topic?.id;
      if(!id) return;
      if(!window.confirm('确定删除该话题？')){
        return;
      }
      try{
        await API.deleteTopic(id);
        this.topics = (this.topics || []).filter(t => t.id !== id);
        if(this.topicDialog.topic?.id === id){
          this.goTopicsList();
        }
        this.showToast('话题已删除', 'success');
      }catch(e){
        this.showToast(e.response?.data?.message || '删除失败', 'error');
      }
    },
    async openTopic(topic){
      if(!topic || !topic.id) return;
      // 若在用户资料弹窗里点击，先关闭资料弹窗避免遮挡
      this.ui.showUserProfile = false;
      this.ui.showTopicDialog = true;
      this.topicDialog.loading = true;
      this.topicDialog.topic = null;
      this.topicDialog.message = '';
      this.topicDialog.replyContent = '';
      this.topicDialog.replyTarget = null;
      try{
        const { data } = await API.topicDetail(topic.id);
        this.topicDialog.topic = {
          ...data,
          replies: this.normalizeReplies(data.replies || [])
        };
      }catch(e){
        this.topicDialog.message = e.response?.data?.message || '加载失败';
      }finally{
        this.topicDialog.loading = false;
      }
    },
    async submitReply(){
      if(!this.state.token){
        this.showToast('请先登录', 'error');
        return;
      }
      const topic = this.topicDialog.topic;
      if(!topic?.id) return;
      const content = (this.topicDialog.replyContent || '').trim();
      if(!content){
        this.topicDialog.message = '请输入回复内容';
        return;
      }
      try{
        const parentId = this.topicDialog.replyTarget?.id || null;
        const { data } = await API.replyTopic(topic.id, { content, parentId });
        const newReply = { ...data, children: [] };
        if(parentId){
          const parent = this.findReplyById(topic.replies || [], parentId);
          if(parent){
            if(!Array.isArray(parent.children)){
              this.$set(parent, 'children', []);
            }
            parent.children.push(newReply);
          }else{
            // fallback: append to root to avoid losing data
            if(!topic.replies) this.$set(topic, 'replies', []);
            topic.replies.push(newReply);
          }
        }else{
          if(!topic.replies) this.$set(topic, 'replies', []);
          topic.replies.push(newReply);
        }
        this.topicDialog.replyContent = '';
        this.topicDialog.replyTarget = null;
        this.topicDialog.message = '已回复';
        this.showToast('回复已发布', 'success');
      }catch(e){
        this.topicDialog.message = e.response?.data?.message || '回复失败';
        this.showToast(this.topicDialog.message, 'error');
      }
    },
    async deleteReply(reply){
      const topic = this.topicDialog.topic;
      if(!topic?.id || !reply?.id) return;
      try{
        await API.deleteReply(topic.id, reply.id);
        this.removeReplyById(topic.replies || [], reply.id);
        this.showToast('回复已删除', 'success');
      }catch(e){
        this.showToast(e.response?.data?.message || '删除失败', 'error');
      }
    },
    setReplyTarget(reply){
      if(!reply) return;
      const targetId = reply.parentId || reply.parent_id || reply.id;
      const username = (reply.user && reply.user.username) || '用户';
      this.topicDialog.replyTarget = { id: targetId, username };
      this.topicDialog.message = '';
    },
    clearReplyTarget(){
      this.topicDialog.replyTarget = null;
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
    async openUserProfile(user){
      const id = typeof user === 'object' ? user.id : Number(user);
      if(!id) return;
      this.ui.showUserProfile = true;
      this.publicProfile.loading = true;
      this.publicProfile.data = null;
      this.publicProfile.message = '';
      try{
        const { data } = await API.userProfile(id);
        this.publicProfile.data = data;
      }catch(e){
        this.publicProfile.message = e.response?.data?.message || '加载失败';
      }finally{
        this.publicProfile.loading = false;
      }
    },
    async copyUrl(url){
      if(!url) return;
      try{
        if(navigator.clipboard?.writeText){
          await navigator.clipboard.writeText(url);
        }else{
          const textarea = document.createElement('textarea');
          textarea.value = url;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.focus();
          textarea.select();
          document.execCommand('copy');
          document.body.removeChild(textarea);
        }
        this.showToast('链接已复制', 'success');
      }catch{
        this.showToast('复制失败，请手动操作', 'error');
      }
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
    async handleAvatarUpload(event){
      const file = event?.target?.files?.[0];
      if(!file){
        return;
      }
      if(file.size > 2 * 1024 * 1024){
        this.ui.avatarMsg = '文件大小超过 2MB';
        event.target.value = '';
        return;
      }
      this.uploadingAvatar = true;
      this.ui.avatarMsg = '上传中…';
      try{
        const formData = new FormData();
        formData.append('avatar', file);
        const { data } = await API.uploadAvatar(formData);
        if(data?.url){
          const nextUrl = (data.user && data.user.avatarUrl) || data.url;
          if(nextUrl){
            this.applyUserUpdate({ avatarUrl: nextUrl });
          }
          this.ui.avatarMsg = '上传成功';
          this.showToast('头像已更新', 'success');
        }else{
          this.ui.avatarMsg = '上传失败';
          this.showToast('上传失败', 'error');
        }
      }catch(e){
        const message = e.response?.data?.message || '上传失败';
        this.ui.avatarMsg = message;
        this.showToast(message, 'error');
      }finally{
        this.uploadingAvatar = false;
        if(event?.target){
          event.target.value = '';
        }
      }
    },
    initSlider(){
      this.teardownSlider();
      const navItems = Array.from(this.$el.querySelectorAll('#sliderNav li span'));
      const slides = Array.from(this.$el.querySelectorAll('#sliderSequence .slider-item'));
      if(!navItems.length || navItems.length !== slides.length){
        return;
      }

      const activate = index => {
        this.sliderCurrent = index;
        slides.forEach((slide, i) => {
          slide.classList.toggle('active', i === index);
        });
        navItems.forEach((nav, i) => {
          nav.classList.toggle('active', i === index);
        });
      };

      const startAutoplay = () => {
        this.clearSliderTimer();
        this.sliderTimer = setInterval(() => {
          const nextIndex = (this.sliderCurrent + 1) % slides.length;
          activate(nextIndex);
        }, 5000);
      };

      const clearTimer = () => this.clearSliderTimer();
      const resumeTimer = () => startAutoplay();

      navItems.forEach((nav, index) => {
        const handleClick = () => {
          activate(index);
          startAutoplay();
        };
        const handleEnter = () => {
          activate(index);
          this.clearSliderTimer();
        };
        const handleLeave = () => resumeTimer();

        nav.addEventListener('click', handleClick);
        nav.addEventListener('mouseenter', handleEnter);
        nav.addEventListener('mouseleave', handleLeave);
        nav._sliderHandlers = { handleClick, handleEnter, handleLeave };
      });

      const sequence = this.$el.querySelector('#sliderSequence');
      if(sequence){
        sequence.addEventListener('mouseenter', clearTimer);
        sequence.addEventListener('mouseleave', resumeTimer);
      }

      this.sliderContext = {
        navItems,
        slides,
        sequence,
        clearTimer,
        resumeTimer,
        startAutoplay
      };

      activate(0);
      startAutoplay();
    },
    clearSliderTimer(){
      if(this.sliderTimer){
        clearInterval(this.sliderTimer);
        this.sliderTimer = null;
      }
    },
    teardownSlider(){
      if(!this.sliderContext){
        return;
      }
      const { navItems, sequence, clearTimer, resumeTimer } = this.sliderContext;
      navItems.forEach(nav => {
        const handlers = nav._sliderHandlers;
        if(handlers){
          nav.removeEventListener('click', handlers.handleClick);
          nav.removeEventListener('mouseenter', handlers.handleEnter);
          nav.removeEventListener('mouseleave', handlers.handleLeave);
          delete nav._sliderHandlers;
        }
      });
      if(sequence){
        sequence.removeEventListener('mouseenter', clearTimer);
        sequence.removeEventListener('mouseleave', resumeTimer);
      }
      this.sliderContext = null;
      this.clearSliderTimer();
    },
    toggleTheme() {
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      storeTheme(this.theme);
      applyTheme(this.theme);
    }
  }
});


