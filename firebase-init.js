
const firebaseConfig = {
  apiKey: "AIzaSyCLKQtVl1igpk0AdyTkg3PBmqAPsZJjTJc",
  authDomain: "chess-arena-be5d5.firebaseapp.com",
  databaseURL: "https://chess-arena-be5d5-default-rtdb.firebaseio.com",
  projectId: "chess-arena-be5d5",
  storageBucket: "chess-arena-be5d5.firebasestorage.app",
  messagingSenderId: "921833715266",
  appId: "1:921833715266:web:f32a3dd78ac6fe7fac1fdb",
  measurementId: "G-SRNZRQ0476"
};

firebase.initializeApp(firebaseConfig);

const auth = firebase.auth();
const database = firebase.database();

window.chessFirebase = {
  auth,
  database
};
