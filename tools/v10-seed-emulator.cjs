// Test data only: force loopback emulator hosts before initializing Firebase.

const {initializeApp,deleteApp,getApp}=require('firebase-admin/app');const {getFirestore,Timestamp}=require('firebase-admin/firestore');const {getAuth}=require('firebase-admin/auth');
process.env.FIRESTORE_EMULATOR_HOST='127.0.0.1:8080';process.env.FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099';
initializeApp({projectId:'noahxdm-eip'});
(async()=>{const db=getFirestore();const ts=(d)=>Timestamp.fromDate(new Date(d));
for(const [uid,name,role] of [['v10-admin','設計驗證','admin'],['v10-colleague','測試同仁','user']]) {try{await getAuth().createUser({uid,email:uid+'@example.test',password:'V10-test-only-2026'});}catch(e){if(e.code!=='auth/uid-already-exists')throw e;}
await db.doc('users/'+uid).set({name,email:uid+'@example.test',role,startDate:ts('2024-01-01'),jobTitle:'工程師',jobRank:'P3',remainingLeaveHours:80,remoteWorkEligibility:'WFH2',remoteWorkRecommender:[],phone:'',telegramUsername:''});}
await db.doc('systemConfig/license').set({maxUsers:10,initialSettlementYear:2024,timeFilterRange:true,overtimePriorityReplacedByLeave:[]});
for(let i=0;i<6;i++)await db.doc('attendanceLogs/v10-'+i).set({userId:i%2?'v10-admin':'v10-colleague',type:4,startDateTime:ts('2026-11-17T01:00:00Z'),endDateTime:ts('2026-11-17T10:00:00Z'),hours:8,reason:'本機驗證資料：個人行程與跨裝置版面檢查',status:i%2?'pending':'approved',proxyUserId:'v10-colleague',createdAt:Timestamp.now()});
console.log('Local emulator fixtures ready (2 users, 6 attendance records).');await deleteApp(getApp());})();
