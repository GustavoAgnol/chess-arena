// firebase-init.js

const firebaseConfig = {
  apiKey: "AIzaSyCLKQtV1igpk0AdyTkg3PBmqAPsZJjTJc",
  authDomain: "chess-arena-be5d5.firebaseapp.com",
  databaseURL: "https://chess-arena-be5d5-default-rtdb.firebaseio.com",
  projectId: "chess-arena-be5d5",
  appId: "1:921833715266:web:f32a3dd78ac6fe7fac1fdb"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const database = firebase.database();

window.chessFirebase = {
  auth,
  database
};