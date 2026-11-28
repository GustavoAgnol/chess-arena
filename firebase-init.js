// firebase-init.js

const firebaseConfig = {
  apiKey: "COLE_SUA_API_KEY",
  authDomain: "chess-arena-be5d5.firebaseapp.com",
  databaseURL: "https://chess-arena-be5d5-default-rtdb.firebaseio.com",
  projectId: "chess-arena-be5d5",
  appId: "COLE_SEU_APP_ID"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const database = firebase.database();

window.chessFirebase = {
  auth,
  database
};