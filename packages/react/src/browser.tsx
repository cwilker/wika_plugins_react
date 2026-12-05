import {useEffect,useRef,type ButtonHTMLAttributes} from 'react';
import {bindWikaButton,type WikaBrowser,type WebsiteAction,type WebsiteOperation} from '@wika/core/browser';
export type WikaActionButtonProps=Omit<ButtonHTMLAttributes<HTMLButtonElement>,'onClick'|'onError'> & {wallet:WikaBrowser;action:WebsiteAction;onOperation?:(operation:WebsiteOperation)=>void;onError?:(error:Error)=>void};
/** Uses exactly the same browser facade and native approvals as plain HTML. Call wallet.prepare on mount. */
export function WikaActionButton({wallet,action,onOperation,onError,children,...props}:WikaActionButtonProps){
 const button=useRef<HTMLButtonElement>(null),current=useRef({action,onOperation,onError});current.current={action,onOperation,onError};
 useEffect(()=>{if(!button.current)return;return bindWikaButton(button.current,wallet,()=>current.current.action,operation=>current.current.onOperation?.(operation),error=>current.current.onError?.(error));},[wallet]);
 return <button {...props} type={props.type??'button'} ref={button} data-wika-action={action.kind} data-wika-url={'url' in action?action.url:undefined}>{children}</button>;
}
