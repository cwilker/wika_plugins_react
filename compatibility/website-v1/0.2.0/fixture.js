// Historical V1 site: leave unchanged when releasing newer wallets or SDKs.
import {createWikaBrowser,mountWikaWidgets} from './wika.js';
const wallet=createWikaBrowser({appName:'Unchanged V1 blog',genesisHash:'0xe32511b7db36abc5c8ee73731de6a9c0e49ec009897af8dade4a54421007e09c'});
try{await wallet.prepare();mountWikaWidgets(document,wallet);document.querySelector('#status').textContent='Frozen V1 ready';}catch(error){document.querySelector('#status').textContent=error.message;}
