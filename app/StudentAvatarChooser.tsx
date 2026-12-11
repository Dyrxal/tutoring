import {StudentAvatar,studentAvatars} from "./StudentAvatar";

export default function StudentAvatarChooser({value,onChange}:{value:string;onChange:(value:string)=>void}){return <fieldset className="avatar-choice-field"><legend>Choose an avatar</legend><div className="avatar-choices">{studentAvatars.map(({key,label})=><button type="button" key={key} className={value===key?"selected":""} aria-pressed={value===key} onClick={()=>onChange(key)}><StudentAvatar avatarKey={key} name={label}/><span>{label}</span></button>)}</div></fieldset>}
