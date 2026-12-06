// Stands in for the claude command in tests: createServer({claude:{command:process.execPath,args:[thisFile]}}).
// `--version` succeeds. A -p run reads the prompt on stdin and prints the JSON that `claude -p --output-format json`
// prints. When CRS_FAKE_LOG names a file, each run appends {args, prompt} to it as one JSON line.
// A question containing FAKE_FAIL gets an error result; FAKE_SLOW waits 1.5 s before answering.
import {appendFileSync} from 'node:fs';

const args=process.argv.slice(2);
if(args.includes('--version')){console.log('0.0.0 (fake claude)');process.exit(0);}
let prompt='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',c=>prompt+=c);
process.stdin.on('end',async()=>{
 if(process.env.CRS_FAKE_LOG)appendFileSync(process.env.CRS_FAKE_LOG,JSON.stringify({args,prompt})+'\n');
 const question=(prompt.match(/^質問：(.*)$/m)||[])[1]||'';
 if(question.includes('FAKE_SLOW'))await new Promise(r=>setTimeout(r,1500));
 if(question.includes('FAKE_FAIL')){console.log(JSON.stringify({type:'result',subtype:'error_during_execution',is_error:true}));return;}
 const range=(prompt.match(/^選択された範囲：(.*)$/m)||[])[1]||'';
 console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:`テストの回答：${range}\n${question}`}));
});
