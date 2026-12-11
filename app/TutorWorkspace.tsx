import Workspace,{type WorkspaceIdentity} from "./Workspace";

export default function TutorWorkspace(props:WorkspaceIdentity){
 return <Workspace {...props} initialRole="tutor"/>;
}
