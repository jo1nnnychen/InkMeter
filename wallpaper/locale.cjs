'use strict';
// Resolve only UI language metadata and native navigation labels, never chat content.
module.exports=function clientLanguage(){
  const root=document.documentElement;
  const app=document.querySelector('#root,#app,[data-codex-window-type]');
  const explicit=app?.getAttribute('lang')||app?.getAttribute('data-locale')||
    document.body?.getAttribute('lang')||root.getAttribute('data-locale');
  let locale=explicit||root.lang;
  if(!explicit){
    const nav=document.querySelector('[data-sidebar-navigation-root]');
    const items=nav?.querySelectorAll('[data-sidebar-destination]')||[];
    for(const node of items){
      const name=(node.getAttribute('aria-label')||node.textContent||'').trim();
      if(/^(?:新聊天|新对话|新建对话|新交谈|新增聊天|新對話|新增對話)$/.test(name))return 'zh-CN';
      if(/^New (?:chat|thread|conversation)$/i.test(name))return 'en';
    }
  }
  return /^zh(?:[-_]|$)/i.test(locale||navigator.language||'en')?'zh-CN':'en';
};
