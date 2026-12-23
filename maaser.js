const form=document.querySelector('#login-form');
const username=document.querySelector('#username');
const password=document.querySelector('#password');
const error=document.querySelector('#error');
const submit=document.querySelector('#submit');
const login=document.querySelector('#login');
const success=document.querySelector('#success');
form.addEventListener('submit',async event=>{
 event.preventDefault();
 if(submit.disabled)return;
 submit.disabled=true;error.textContent='';
 try{
  const res=await fetch('/api/functions/v1/kupa-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:username.value.trim(),password:password.value})});
  if(res.status===401||res.status===403)throw new Error('שם המשתמש או הסיסמה אינם תקינים');
  if(!res.ok)throw new Error('לא ניתן להתחבר כרגע. נסו שוב מאוחר יותר.');
  const result=await res.json();
  if(!result.guest&&!result.access_token)throw new Error('שם המשתמש או הסיסמה אינם תקינים');
  document.querySelector('#success-title').textContent=result.guest?'מצב אורח':'הכניסה הצליחה';
  login.hidden=true;success.hidden=false;
 }catch(e){error.textContent=e.message||'לא ניתן להתחבר כרגע';}
 finally{password.value='';submit.disabled=false;}
});
document.querySelector('#exit').addEventListener('click',()=>{success.hidden=true;login.hidden=false;form.reset();error.textContent='';username.focus();});
