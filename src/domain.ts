export type PricingModel='Per page'|'Per experiment'|'Per record'|'Custom quotation';
/** Listed unit rates are multiplied for page/experiment scopes; record/quotation prices are total quoted starting amounts. */
export function computeListedTotal(price:number,quantity:number,model:PricingModel):number{
 if(!Number.isSafeInteger(price)||price<1)throw new Error('Price must be a positive whole-rupee amount');
 if(!Number.isSafeInteger(quantity)||quantity<1)throw new Error('Quantity must be at least one');
 const total=model==='Per page'||model==='Per experiment'?price*quantity:price;
 if(!Number.isSafeInteger(total)||total>10_000_000)throw new Error('Booking total is outside the supported range');
 return total;
}
