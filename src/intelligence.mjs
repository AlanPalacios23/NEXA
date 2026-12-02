// Recommendations use observed walk-in demand from closed lots of the same product.
// A cold-start heuristic is explicitly distinguished from observed history.
export function forecast({paid,capacity,history=[]}){
 const samples=history.slice(0,7).map(x=>x.walkin);
 const extra=samples.length?Math.ceil(samples.reduce((a,b)=>a+b,0)/samples.length):Math.ceil(paid*.15);
 return {units:Math.min(capacity,paid+extra),extra:Math.min(capacity-paid,extra),samples:samples.length,method:samples.length?'mean_walkin_7':'cold_start_15pct'};
}
export function summarize(rows){
 return rows.reduce((a,r)=>({closedLots:a.closedLots+1,produced:a.produced+r.produced,sold:a.sold+r.sold,waste:a.waste+r.waste,productionCost:a.productionCost+r.produced*r.cost,observedWasteCost:a.observedWasteCost+r.waste*r.cost,habitualDifference:a.habitualDifference+r.usual-r.produced}),{closedLots:0,produced:0,sold:0,waste:0,productionCost:0,observedWasteCost:0,habitualDifference:0});
}
