import { initializeApp } from '@firebase/app';
import { getAuth } from '@firebase/auth';

const firebaseApp = initializeApp({
  apiKey: 'AIzaSyCIhKBL3s3wrouC1VVRWl6F0FOfm5PjYWE',
  authDomain: 'valkyrian-claws.firebaseapp.com',
  projectId: 'valkyrian-claws',
  storageBucket: 'valkyrian-claws.firebasestorage.app',
  messagingSenderId: '403688324256',
  appId: '1:403688324256:web:b2def3639626e461505dc5',
});

export const firebaseAuth = getAuth(firebaseApp);
