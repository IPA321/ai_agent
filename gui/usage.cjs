// Stream fragments are estimates. Never add reasoning to output: it is already included.
function reset(v){
 v.tokens={step:v.step,budget:v.budget,reasoning:0,estimated:true};
}
function delta(v,text){
 if(!v.tokens.estimated||!text)return;
 // Most engine events are single tokens. Some backends combine several.
 const size=Buffer.byteLength(text);
 v.tokens.reasoning+=size<=16?1:Math.ceil(size/4)
}
const valid=n=>Number.isSafeInteger(n)&&n>=0;
function usage(v,u){
 if(!u||!v.tokens)return;
 const input=u.prompt_tokens??u.input_tokens,output=u.completion_tokens??u.output_tokens;
 const reasoning=u.completion_tokens_details?.reasoning_tokens??u.output_tokens_details?.reasoning_tokens??u.reasoning_tokens;
 if(valid(input))v.tokens.input=input;
 if(valid(output))v.tokens.output=output;
 if(valid(reasoning)&&(reasoning||!v.tokens.reasoning)){
  v.tokens.reasoning=reasoning;v.tokens.estimated=false
 }
}
function metadata(v){
 if(!v.tokens||(!v.tokens.reasoning&&v.tokens.output==null))return {};
 return {tokens:{...v.tokens}}
}
module.exports={reset,delta,usage,metadata};
