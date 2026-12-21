import type {CartItem} from '@/contexts/CartContext';
export function applyCartAddition(items:CartItem[],item:CartItem,single:boolean){
 if(!Number.isInteger(item.quantity)||item.quantity<=0)return {items,added:0};
 const index=items.findIndex(i=>i.productId===item.productId&&i.size===item.size&&i.color===item.color);
 if(index>=0&&single)return {items,added:0};
 const added=single?1:item.quantity;
 const next=[...items];
 if(index>=0)next[index]={...next[index],quantity:next[index].quantity+added};else next.push({...item,quantity:added});
 return {items:next,added};
}
