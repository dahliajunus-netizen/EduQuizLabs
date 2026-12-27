'use client';

import type React from 'react';
import { useEffect, useState } from 'react';
import { CreditsDialog } from '@/components/credits-dialog';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Loader2, Award, Radio } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';



export function LoginForm() {
  const router = useRouter();
  const [showPassword,setShowPassword]=useState(false),[submitting,setSubmitting]=useState(false),[error,setError]=useState<string|null>(null),[isCreditsOpen,setIsCreditsOpen]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[passwordTouched,setPasswordTouched]=useState(false);
  const showPasswordError=passwordTouched&&password.length>0&&password.length<8;
  // SessionWatcher sends people here with ?expired=1 when their session ran out.
  const [sessionExpired,setSessionExpired]=useState(false);
  useEffect(()=>{try{if(new URLSearchParams(window.location.search).get('expired')==='1')setSessionExpired(true);}catch{}},[]);
  async function handleSubmit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();setError(null);setPasswordTouched(true);const cleanEmail=email.trim().toLowerCase();
    if(!cleanEmail)return setError('Please enter your email.');if(password.length<8)return setError('Password must be at least 8 characters.');
    setSubmitting(true);
    try{
      const response=await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:cleanEmail,password}),cache:'no-store'});
      const data=await response.json().catch(()=>({}));
      if(!response.ok||!data?.user?.id){throw new Error(String(data?.error||'Unable to sign in.'));}
      // Keep only non-secret profile information in browser storage. The
      // access/refresh tokens are now HttpOnly cookies and are inaccessible to JS.
      localStorage.setItem('current_user',JSON.stringify(data.user));
      localStorage.setItem('supabase_user_id',String(data.user.id));
      localStorage.removeItem('supabase_access_token');
      localStorage.removeItem('supabase_refresh_token');
      localStorage.removeItem('eduquizlabs_remembered_session');
      const role=String(data.user.role||'student').trim().toLowerCase();
      router.replace(`/dashboard/${role==='teacher'?'teacher':role==='parent'?'parent':'student'}`);
    }catch(err){console.error('[Login] Login error:',err);setError(err instanceof Error?err.message:'Could not connect to the authentication service.');}finally{setSubmitting(false);}
  }
  return <div className="relative">
    <div className="mb-5 flex items-center justify-between">
      <Link href="/join?from=signin" className="inline-flex"><Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-3 text-xs"><Radio size={14}/> Join Live Quiz</Button></Link>
      <Button type="button" variant="ghost" size="sm" id="open-credits" aria-haspopup="dialog" onClick={() => setIsCreditsOpen(true)} className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"><Award size={14}/> Credits</Button>
    </div>
    {sessionExpired&&!error&&<div role="status" className="mb-5 rounded-lg border border-primary/25 bg-primary/10 p-3 text-sm font-medium text-primary">Your session expired. Please sign in again.</div>}
    {error&&<div role="alert" className="mb-5 break-words rounded-lg border border-red-500/20 bg-red-500/10 p-3 text-sm font-medium text-red-500">{error}</div>}
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2"><Label htmlFor="email">Email</Label><Input id="email" name="email" type="email" autoComplete="email" placeholder="you@school.edu" required value={email} onChange={e=>{setEmail(e.target.value);setError(null)}} className="h-11 bg-background"/></div>
      <div className="flex flex-col gap-2"><Label htmlFor="password">Password</Label><div className="relative"><Input id="password" name="password" type={showPassword?'text':'password'} autoComplete="current-password" placeholder="Enter your password" required value={password} onChange={e=>{setError(null);setPassword(e.target.value);setPasswordTouched(true)}} className={`h-11 bg-background pr-11 transition-colors ${showPasswordError?'border-red-500 focus-visible:ring-1 focus-visible:ring-red-500':'focus-visible:ring-2 focus-visible:ring-primary'}`}/><button type="button" onClick={()=>setShowPassword(p=>!p)} aria-label={showPassword?'Hide password':'Show password'} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground transition-colors hover:text-foreground">{showPassword?<EyeOff className="size-4"/>:<Eye className="size-4"/>}</button></div>{showPasswordError&&<p className="text-xs font-medium text-red-500">Password must be at least 8 characters.</p>}</div>
      <Link href="/account-help" className="self-end text-sm font-medium text-primary underline-offset-4 hover:underline">Forgot password or need help?</Link>
      <Button type="submit" disabled={submitting} className="mt-1 h-11 w-full text-base">{submitting?<><Loader2 className="size-4 animate-spin"/> Signing in…</>:'Sign in'}</Button>
      <p className="text-center text-sm text-muted-foreground">Don&apos;t have an account? <Link href="/sign-up" className="font-medium text-primary underline-offset-4 hover:underline">Create one</Link></p>
      <p className="text-center text-xs leading-5 text-muted-foreground">By signing in you agree to our <Link href="/terms?from=signin" className="underline underline-offset-2 hover:text-foreground">Terms</Link> and <Link href="/privacy?from=signin" className="underline underline-offset-2 hover:text-foreground">Privacy Policy</Link>.</p>
    </form>
    {isCreditsOpen && <CreditsDialog onDismiss={() => setIsCreditsOpen(false)} />}
  </div>;
}
