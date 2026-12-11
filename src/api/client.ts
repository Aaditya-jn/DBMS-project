const API = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';
export type Issue={id:number;title:string;description:string;category:string;location:string;latitude:number|null;longitude:number|null;image_url:string|null;status:string;reporter_id:number;created_at:string;upvote_count:number;has_upvoted:boolean};
export type User={id:number;name:string;email:string;role:string};
type TokenResponse={access_token:string;token_type:string;user:User};
async function request<T>(path:string, options:RequestInit={}):Promise<T>{const token=localStorage.getItem('token');const headers=new Headers(options.headers);if(token)headers.set('Authorization',`Bearer ${token}`);if(options.body&&!(options.body instanceof FormData))headers.set('Content-Type','application/json');const res=await fetch(`${API}${path}`,{...options,headers});if(!res.ok){const data=await res.json().catch(()=>({}));throw new Error(data.detail??'Something went wrong');}return res.json();}
export const api={
  signup:(body:{name:string;email:string;password:string})=>request<TokenResponse>('/auth/signup',{method:'POST',body:JSON.stringify(body)}),
  login:(body:{email:string;password:string})=>request<TokenResponse>('/auth/login',{method:'POST',body:JSON.stringify(body)}),
  me:()=>request<User>('/auth/me'),
  issues:(params='')=>request<{items:Issue[];total:number}>(`/issues${params}`),
  issue:(id:number)=>request<Issue>(`/issues/${id}`),
  createIssue:(body:FormData)=>request<Issue>('/issues',{method:'POST',body}),
  upvote:(id:number)=>request<Issue>(`/issues/${id}/upvote`,{method:'POST'}),
  updateStatus:(id:number,status:string)=>request<Issue>(`/admin/issues/${id}/status`,{method:'PATCH',body:JSON.stringify({status})}),
};
export const asset=(path:string|null)=>path?`${API}${path}`:'';
