import {onCall,HttpsError} from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';
admin.initializeApp();
const db=admin.firestore();

/** Price and status transitions are trusted server operations. Client writes to booking docs are denied by rules. */
export const bookingAction=onCall(async req=>{
 if(!req.auth)throw new HttpsError('unauthenticated','Sign in required');
 const {bookingId,action,amount}=req.data as {bookingId:string;action:string;amount?:number};
 if(typeof bookingId!=='string'||!bookingId)throw new HttpsError('invalid-argument','Booking id required');
 const bookingRef=db.doc(`bookings/${bookingId}`);
 await db.runTransaction(async tx=>{
  const snap=await tx.get(bookingRef);if(!snap.exists)throw new HttpsError('not-found','Booking not found');
  const b=snap.data()!;const uid=req.auth!.uid;
  if(uid!==b.customerUid&&uid!==b.writerUid)throw new HttpsError('permission-denied','Booking participant only');
  const now=admin.firestore.FieldValue.serverTimestamp();const messages=db.collection(`bookings/${bookingId}/messages`);
  if(action==='propose'){
   if(!Number.isSafeInteger(amount)||amount!<1||amount!>10000000)throw new HttpsError('invalid-argument','Enter a valid whole-rupee amount');
   if(!['Negotiating','Awaiting confirmation'].includes(b.status))throw new HttpsError('failed-precondition','Price changes are closed for this booking');
   tx.update(bookingRef,{status:'Negotiating',currentProposal:{amount,by:uid,createdAt:now}});
   tx.create(messages.doc(),{by:uid,senderName:req.auth!.token.name||'',text:`Price proposal: ₹${amount}`,amount,type:'proposal',time:new Date().toLocaleString('en-IN'),createdAt:now});
  }else if(action==='accept'){
   const p=b.currentProposal;if(!p||p.by===uid||!Number.isSafeInteger(p.amount))throw new HttpsError('failed-precondition','There is no other-party price proposal to accept');
   tx.update(bookingRef,{status:'Confirmed',price:p.amount,agreedAt:now,confirmedBy:[b.customerUid,b.writerUid],currentProposal:admin.firestore.FieldValue.delete()});
   tx.create(messages.doc(),{by:uid,type:'system',text:`Price agreed at ₹${p.amount}. Booking confirmed.`,amount:p.amount,time:new Date().toLocaleString('en-IN'),createdAt:now});
  }else if(action==='reject'){
   const p=b.currentProposal;if(!p||p.by===uid)throw new HttpsError('failed-precondition','No other-party proposal to reject');
   tx.update(bookingRef,{currentProposal:admin.firestore.FieldValue.delete()});
   tx.create(messages.doc(),{by:uid,type:'system',text:'Price proposal declined. Continue discussing in chat.',time:new Date().toLocaleString('en-IN'),createdAt:now});
  }else{
   const transitions:Record<string,{from:string[];to:string;only?:string}>={start:{from:['Confirmed'],to:'In progress',only:b.writerUid},resume:{from:['Revision requested'],to:'In progress',only:b.writerUid},submit:{from:['In progress'],to:'Submitted',only:b.writerUid},complete:{from:['Submitted'],to:'Completed',only:b.customerUid},revise:{from:['Submitted'],to:'Revision requested',only:b.customerUid},cancel:{from:['Negotiating','Confirmed','In progress','Submitted'],to:'Cancelled'}};
   const t=transitions[action];if(!t||t.only&&t.only!==uid||!t.from.includes(b.status))throw new HttpsError('failed-precondition','This booking transition is not allowed');
   if(action==='complete'){const writerRef=db.doc(`writers/${b.writerUid}`);const writer=await tx.get(writerRef);if(writer.exists)tx.update(writerRef,{completed:admin.firestore.FieldValue.increment(1)})}tx.update(bookingRef,{status:t.to,updatedAt:now});tx.create(messages.doc(),{by:uid,type:'system',text:`Booking status updated: ${t.to}.`,time:new Date().toLocaleString('en-IN'),createdAt:now});
  }
 });return{ok:true};
});

/** Reviews are unique per booking and only the booking customer may review a completed booking. */
export const createReview=onCall(async req=>{
 if(!req.auth)throw new HttpsError('unauthenticated','Sign in required');
 const {bookingId,rating,text}=req.data as {bookingId:string;rating:number;text:string};
 if(!Number.isInteger(rating)||rating<1||rating>5||typeof text!=='string'||text.trim().length>1000)throw new HttpsError('invalid-argument','Invalid review');
 const bookingRef=db.doc(`bookings/${bookingId}`),reviewRef=db.doc(`reviews/${bookingId}_${req.auth.uid}`);
 await db.runTransaction(async tx=>{const [booking,prior]=await Promise.all([tx.get(bookingRef),tx.get(reviewRef)]);if(!booking.exists||booking.data()?.customerUid!==req.auth!.uid||booking.data()?.status!=='Completed')throw new HttpsError('failed-precondition','Only a customer on a completed booking may review');if(prior.exists)throw new HttpsError('already-exists','A review was already submitted for this booking');const writerRef=db.doc(`writers/${booking.data()!.writerUid}`);const writer=await tx.get(writerRef);tx.create(reviewRef,{bookingId,writerUid:booking.data()!.writerUid,reviewerUid:req.auth!.uid,rating,text:text.trim(),createdAt:admin.firestore.FieldValue.serverTimestamp()});if(writer.exists){const oldCount=Number(writer.data()?.reviews||0),oldRating=Number(writer.data()?.rating||0);tx.update(writerRef,{rating:(oldRating*oldCount+rating)/(oldCount+1),reviews:admin.firestore.FieldValue.increment(1)})}});return{ok:true};
});
