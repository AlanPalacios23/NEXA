// Fixed aggregate fields only. No individual records or identifiers are exported.
export function impactReport(impact,mode){
 const rows=[['origen',mode==='demo'?'demostracion_simulada':'piloto_bancario_restringido'],['moneda','MXN'],['unidad_monetaria','centavos'],['lotes_cerrados',impact.closedLots],['piezas_producidas',impact.produced],['piezas_vendidas',impact.sold],['piezas_merma',impact.waste],['costo_produccion_centavos',impact.productionCost],['costo_merma_centavos',impact.observedWasteCost],['diferencia_vs_habitual_declarada',impact.habitualDifference]];
 return 'indicador,valor\r\n'+rows.map(([k,v])=>k+','+v).join('\r\n')+'\r\n';
}
