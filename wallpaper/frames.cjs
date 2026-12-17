'use strict';
// Milliseconds from visible animation frames. Discard idle/suspended gaps.
module.exports=function frameGuard(){
  let begin=null,last=null,frames=0,slow=0;
  return time=>{
    if(last===null||time-last>1500||time<=last){
      begin=last=time;frames=slow=0;return false;
    }
    last=time;frames++;
    const dt=time-begin;
    if(dt<2000)return false;
    slow=frames*1000/dt<30?slow+1:0;
    begin=time;frames=0;
    return slow>=3;
  };
};
