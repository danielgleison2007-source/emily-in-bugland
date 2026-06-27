import { initializeApp } from "firebase/app";
import { getDatabase } from "firebase/database";

const firebaseConfig = {
  apiKey: "AIzaSyC9fbQSh7k3th-SrGk_6Eg1YxIm00G0ODk",
  authDomain: "emily-in-bugland.firebaseapp.com",
  databaseURL: "https://emily-in-bugland-default-rtdb.firebaseio.com",
  projectId: "emily-in-bugland",
  storageBucket: "emily-in-bugland.firebasestorage.app",
  messagingSenderId: "233119385288",
  appId: "1:233119385288:web:1a6333237a1b2664e307fd"
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
