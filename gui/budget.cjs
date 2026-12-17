// Keep generation capacity independent of the thinking budget.
const levels=Object.freeze({low:2048,medium:4096,high:8192,xhigh:16384});
function budgetFor(level){
 return typeof level==='string'&&Object.hasOwn(levels,level)?levels[level]:levels.medium
}
function applyBudget(body,tokens){
 body.reasoning_budget_tokens=tokens;
 if(body.model?.startsWith('gemma-'))body.reasoning_budget=tokens;
 return body
}
module.exports={budgetFor,applyBudget};
