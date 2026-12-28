package com.evercrest.soulreader;
import android.content.Context;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.graphics.pdf.PdfRenderer;
import java.util.Locale;
import java.util.regex.Pattern;
/** Conservative, fully local heuristic classifier. Uncertain documents require user review. */
final class BookClassifier {
 static final class Result {final boolean book;final String reason;Result(boolean b,String r){book=b;reason=r;}}
 static final Pattern DOCUMENT=Pattern.compile("\\b(invoice|receipt|aadhaar|aadhar|pan card|certificate|government of india|gazette notification|application form|admit card|marksheet|bank statement|tax return|salary slip|payment receipt|identity card|official memorandum|tender notice|purchase order)\\b");
 static final Pattern BOOK=Pattern.compile("\\b(isbn|copyright|table of contents|chapter one|chapter 1|chapter two|chapter 2|all rights reserved|published by|preface|prologue|epilogue)\\b");
 static Result inspect(Context c,Uri uri,String name){
  String filename=name.toLowerCase(Locale.ROOT).replaceAll("[_.-]+"," ");
  if(DOCUMENT.matcher(filename).find())return new Result(false,"Possible official or personal document");
  int pages=0;StringBuilder words=new StringBuilder();boolean readable=false;
  try(ParcelFileDescriptor fd=c.getContentResolver().openFileDescriptor(uri,"r")){
   if(fd==null)return new Result(false,"Could not inspect file");
   try(PdfRenderer pdf=new PdfRenderer(ParcelFileDescriptor.dup(fd.getFileDescriptor()))){
    pages=pdf.getPageCount();
    if(Build.VERSION.SDK_INT>=35)for(int i=0;i<Math.min(pages,5);i++)try(PdfRenderer.Page page=pdf.openPage(i)){
      Object value=page.getClass().getMethod("getTextContents").invoke(page);
      if(value instanceof Iterable)for(Object block:(Iterable<?>)value){Object text=block.getClass().getMethod("getText").invoke(block);if(text!=null&&words.length()<24000)words.append(text).append(' ');}
    }catch(Exception ignored){}
    readable=words.length()>150;
   }
  }catch(Exception e){return new Result(false,"PDF needs manual review");}
  String body=words.toString().toLowerCase(Locale.ROOT);
  if(DOCUMENT.matcher(body).find()&&!BOOK.matcher(body).find())return new Result(false,"Possible official or financial document");
  int bookSignals=0;java.util.regex.Matcher m=BOOK.matcher(body);while(m.find()&&bookSignals<8)bookSignals++;
  if(readable&&pages>=20&&bookSignals>=2&&!DOCUMENT.matcher(body).find())return new Result(true,"Book structure detected");
  return new Result(false,pages<12?"Short PDF — verify before importing":readable?"Book status uncertain":"Scanned or unextractable PDF");
 }
}