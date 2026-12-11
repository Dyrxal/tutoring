import Workspace,{type WorkspaceIdentity} from "./Workspace";

export default function StudentWorkspace(props:WorkspaceIdentity){
 return <Workspace {...props} initialRole="student"/>;
}
