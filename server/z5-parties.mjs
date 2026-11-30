// In-memory party membership. Authenticate user IDs at the transport boundary.
export function createFriendParties({maxMembers=5,inviteTtlMs=60000,clock=Date.now,blocked=()=>false}={}){
 const parties=new Map(),memberToParty=new Map(),invites=new Map();let next=1;
 const key=(id)=>String(id);
 function prune(){const now=clock();for(const [target,inv] of invites){const p=parties.get(inv.partyId);if(inv.expiresAt<=now||!p||p.leader!==inv.leader||memberToParty.has(target)||p.members.size>=maxMembers||[...p.members].some(id=>blocked(target,id)))invites.delete(target);}}
 function invitation(target){prune();return invites.get(key(target));}
 function create(owner){owner=key(owner);if(memberToParty.has(owner))throw Error('Already in a party');const id='p'+next++;parties.set(id,{id,leader:owner,members:new Set([owner])});memberToParty.set(owner,id);invites.delete(owner);return snapshot(id);}
 function snapshot(id){const p=parties.get(id);return p?{id:p.id,leader:p.leader,members:[...p.members]}:null;}
 function invite(leader,target){leader=key(leader);target=key(target);const id=memberToParty.get(leader),p=parties.get(id);if(!p||p.leader!==leader)throw Error('Leader required');if(p.members.size>=maxMembers)throw Error('Party full');if(memberToParty.has(target))throw Error('Target already in party');if([...p.members].some(id=>blocked(target,id)))throw Error('Invite unavailable');prune();const expiresAt=clock()+inviteTtlMs;invites.set(target,{partyId:id,leader,expiresAt});return {partyId:id,target,expiresAt};}
 function accept(target){target=key(target);const inv=invitation(target),id=inv?.partyId,p=parties.get(id);if(!p||memberToParty.has(target)||p.members.size>=maxMembers)throw Error('Invite unavailable');invites.delete(target);p.members.add(target);memberToParty.set(target,id);return snapshot(id);}
 function pending(user){const inv=invitation(user);return inv?{...snapshot(inv.partyId),expiresAt:inv.expiresAt,remainingMs:Math.max(0,inv.expiresAt-clock())}:null;}
 function decline(user){return invites.delete(key(user));}
 function leave(user){user=key(user);const id=memberToParty.get(user),p=parties.get(id);if(!p)return null;p.members.delete(user);memberToParty.delete(user);if(!p.members.size){parties.delete(id);for(const [target,party] of invites)if(party.partyId===id)invites.delete(target);return null;}if(p.leader===user)p.leader=p.members.values().next().value;prune();return snapshot(id);}
 function get(user){return snapshot(memberToParty.get(key(user)));}
 function onBlock(a,b){a=key(a);b=key(b);if(memberToParty.has(a)&&memberToParty.get(a)===memberToParty.get(b))leave(a);prune();}
 return {create,invite,accept,decline,pending,leave,get,onBlock};
}
