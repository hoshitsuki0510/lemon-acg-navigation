const API = {
  sites: () => axios.get(`/api/sites`),
  topics: () => axios.get(`/api/topics`, auth()),
  topicDetail: (id) => axios.get(`/api/topics/${id}`, auth()),
  createTopic: (payload) => axios.post(`/api/topics`, payload, auth()),
  replyTopic: (id, payload) => axios.post(`/api/topics/${id}/replies`, payload, auth()),
  deleteTopic: (id) => axios.delete(`/api/topics/${id}`, auth()),
  deleteReply: (topicId, replyId) => axios.delete(`/api/topics/${topicId}/replies/${replyId}`, auth()),
  userProfile: (id) => axios.get(`/api/users/${id}`)
};

const {
  getStoredToken, getStoredUser, storeAuth, clearStoredAuth,
  isTokenPersisted, updateStoredUser, auth,
  getStoredTheme, storeTheme, applyTheme, normalizeProfileField
} = LemonShared;

applyTheme(getStoredTheme());
LemonShared.installAuthRedirect({ loginUrl: 'login.html#login', reloadOnLoginPage: false });

new Vue({
  el: '#app',
  data:{
    theme: getStoredTheme(),
    state: { token: getStoredToken(), user: { ...getStoredUser() } },
    sites: [],
    sitesLoading: false,
    sitesMsg: '',
    placeholderLogo: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2272%22 height=%2272%22><rect width=%2272%22 height=%2272%22 fill=%23222%22/><text x=%2236%22 y=%2239%22 fill=%23aaa%22 font-size=%2212%22 text-anchor=%22middle%22>LOGO</text></svg>',
    stripDrag: { active: false, startX: 0, startScrollLeft: 0 },
    topics: [],
    topicsLoading: false,
    newTopic: { title: '', content: '' },
    topicsMsg: '',
    ui: { showTopicDialog: false, showUserProfile: false, searchQuery: '', showDrawer: false, repliesExpanded: false },
    isDetailPage: false,
    topicDialog: { loading: false, topic: null, replyContent: '', message: '', replyTarget: null },
    publicProfile: { loading: false, data: null, message: '' },
    placeholderAvatar: 'data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22120%22 height=%22120%22><circle cx=%2260%22 cy=%2260%22 r=%2260%22 fill=%22%23f3f3f3%22/><text x=%2260%22 y=%2268%22 font-size=%2224%22 fill=%22%23c4c4c4%22 text-anchor=%22middle%22>ME</text></svg>'
  },
  computed:{
    isDarkMode(){ return this.theme === 'dark'; },
    isAdmin(){ return (this.state?.user?.role || '') === 'admin'; },
    activeCategoryLabel(){ return '全部'; },
    userAvatar(){
      const avatar = this.state?.user?.avatarUrl;
      if(!avatar || typeof avatar !== 'string' || !avatar.trim()){
        return this.placeholderAvatar;
      }
      if(avatar.startsWith('http')) return avatar;
      return avatar;
    },
    todayCount(){
      const today = new Date().toDateString();
      return this.topics.filter(t => {
        const time = t.createdAt || t.created_at;
        if(!time) return false;
        return new Date(time).toDateString() === today;
      }).length;
    },
    publicTopics(){
      const list = this.publicProfile?.data?.topics;
      return Array.isArray(list) ? list : [];
    },
    visibleReplies(){
      const replies = this.topicDialog.topic?.replies || [];
      if (!replies.length) return [];
      if (this.ui.repliesExpanded || replies.length <= 5) {
        return replies;
      }
      return replies.slice(0, 5);
    }
  },
  created(){
    const params = new URLSearchParams(window.location.search);
    const topicId = Number(params.get('id'));
    this.isDetailPage = Number.isInteger(topicId) && topicId > 0;
    if(this.isDetailPage){
      this.openTopicDetail(topicId);
    }else{
      this.fetchSites();
      this.fetchTopics();
    }
    applyTheme(this.theme);
  },
  methods:{
    toggleTheme(){
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      storeTheme(this.theme);
      applyTheme(this.theme);
    },
    async fetchSites(){
      this.sitesLoading = true;
      this.sitesMsg = '';
      try{
        const { data } = await API.sites();
        this.sites = Array.isArray(data) ? data : [];
      }catch(e){
        this.sites = [];
        this.sitesMsg = e?.response?.data?.message || '站点加载失败';
      }finally{
        this.sitesLoading = false;
      }
    },
    formatDate: LemonShared.formatDate,
    goHome(){
      window.location.href = 'index.html';
    },
    logout(){
      this.state.token = '';
      this.state.user = {};
      clearStoredAuth();
      this.ui.showDrawer = false;
    },
    openLoginPage(){
      window.location.href = 'login.html';
    },
    openRegisterPage(){
      window.location.href = 'login.html#register';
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
        this.topicsMsg = '请先登录';
        window.location.href = 'login.html#login';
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
      }catch(e){
        this.topicsMsg = e.response?.data?.message || '发布失败';
      }
    },
    async openTopic(topic){
      if(!topic?.id) return;
      window.location.href = `topics.html?id=${topic.id}`;
    },
    async openTopicDetail(topicId){
      const id = Number(topicId);
      if(!Number.isInteger(id) || id <= 0) return;
      this.topicDialog.loading = true;
      this.topicDialog.topic = null;
      this.topicDialog.message = '';
      this.topicDialog.replyContent = '';
      this.topicDialog.replyTarget = null;
      this.ui.repliesExpanded = false;
      try{
        const { data } = await API.topicDetail(id);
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
        this.topicDialog.message = '请先登录';
        window.location.href = 'login.html#login';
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
      }catch(e){
        this.topicDialog.message = e.response?.data?.message || '回复失败';
      }
    },
    async deleteTopic(topic){
      if(!this.isAdmin){
        this.topicDialog.message = '需要管理员权限';
        return;
      }
      const id = typeof topic === 'number' ? topic : topic?.id;
      if(!id) return;
      if(!window.confirm('确定删除该话题？')) return;
      try{
        await API.deleteTopic(id);
        this.topics = (this.topics || []).filter(t => t.id !== id);
        // 如果在详情页，返回列表
        if(this.isDetailPage){
          this.goTopicsList();
        }
      }catch(e){
        const msg = e?.response?.data?.message || '删除失败';
        this.topicDialog.message = msg;
        alert(msg);
      }
    },
    async deleteReply(reply){
      const topic = this.topicDialog.topic;
      if(!topic?.id || !reply?.id) return;
      try{
        await API.deleteReply(topic.id, reply.id);
        this.removeReplyById(topic.replies || [], reply.id);
      }catch(e){
        this.topicDialog.message = e.response?.data?.message || '删除失败';
      }
    },
    setReplyTarget(reply){
      if(!reply) return;
      const targetId = reply.parentId || reply.parent_reply_id || reply.id;
      const username = (reply.user && reply.user.username) || '用户';
      this.topicDialog.replyTarget = { id: targetId, username };
      this.topicDialog.message = '';
    },
    clearReplyTarget(){
      this.topicDialog.replyTarget = null;
    },
    goTopicsList(){
      window.location.href = 'topics.html';
    },
    normalizeReplies: LemonShared.normalizeReplies,
    findReplyById: LemonShared.findReplyById,
    removeReplyById: LemonShared.removeReplyById,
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
        console.log('publicTopics:', Array.isArray(data?.topics) ? data.topics : []);
      }catch(e){
        this.publicProfile.message = e.response?.data?.message || '加载失败';
      }finally{
        this.publicProfile.loading = false;
      }
    },
    getSiteLogoSrc(logoUrl){
      if(!logoUrl) return this.placeholderLogo;
      if(typeof logoUrl === 'string' && logoUrl.startsWith('http')) return logoUrl;
      return logoUrl;
    },
    getLogoSrc(logoUrl) {
      if (!logoUrl) {
        return this.placeholderAvatar;
      }
      if (logoUrl.startsWith('http')) {
        return logoUrl;
      }
      return logoUrl;
    },
    handleSiteLogoError(event){
      if(event?.target){
        event.target.src = this.placeholderLogo;
      }
    },
    onStripMouseDown(event){
      const el = this.$refs.topicsSiteStrip;
      if(!el) return;
      this.stripDrag.active = true;
      this.stripDrag.startX = event.clientX;
      this.stripDrag.startScrollLeft = el.scrollLeft;
    },
    onStripMouseMove(event){
      if(!this.stripDrag.active) return;
      const el = this.$refs.topicsSiteStrip;
      if(!el) return;
      const delta = event.clientX - this.stripDrag.startX;
      el.scrollLeft = this.stripDrag.startScrollLeft - delta;
    },
    onStripMouseUp(){
      this.stripDrag.active = false;
    },
    openSiteExternal(url){
      if(!url) return;
      const safeUrl = typeof url === 'string' ? url.trim() : '';
      if(!safeUrl) return;
      window.open(safeUrl, '_blank');
    },
    handleUserAvatarError(event){
      if(event?.target){
        event.target.src = this.placeholderAvatar;
      }
    },
    toggleRepliesExpanded(){
      this.ui.repliesExpanded = !this.ui.repliesExpanded;
    }
  }
});

