package com.evercrest.soulreader;

import android.app.AlertDialog;
import android.os.Build;
import android.os.SystemClock;
import android.view.ActionMode;
import android.view.Menu;
import android.view.MenuItem;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.webkit.WebView;
import android.widget.EditText;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.UUID;

/** Local passage annotations. No JavaScript bridge is exposed to imported EPUB pages. */
final class ReaderPassages {
    private static final String KEY = "passageAnnotations1";
    private static final int HIGHLIGHT = 0x534f11, NOTE = 0x534f12, BOOKMARK = 0x534f13;
    private final MainActivity app;
    private ActionMode activeMode;
    private JSONObject pending;
    private JSONObject pendingBook;
    private long lastSelectionClosed;

    ReaderPassages(MainActivity app) {
        this.app = app;
    }

    WebView webView() {
        return new ReadingWebView();
    }

    private final class ReadingWebView extends WebView {
        private boolean claimed, selectionAtDown;
        private float x0, y0;

        ReadingWebView() { super(app); }

        @Override public ActionMode startActionMode(ActionMode.Callback cb) {
            return super.startActionMode(cb instanceof SelectionCallback ? cb : new SelectionCallback(this, cb));
        }

        @Override public ActionMode startActionMode(ActionMode.Callback cb, int type) {
            return super.startActionMode(cb instanceof SelectionCallback ? cb : new SelectionCallback(this, cb), type);
        }

        @Override public boolean onTouchEvent(MotionEvent event) {
            if (app.web != this || app.returningToLibrary || app.readerEntering) return super.onTouchEvent(event);
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                x0 = event.getX(); y0 = event.getY(); claimed = false; selectionAtDown = activeMode != null;
                app.touch(event); super.onTouchEvent(event); return true;
            }
            if (claimed) {
                app.touch(event);
                if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) claimed = false;
                return true;
            }
            if (activeMode != null || selectionAtDown) return super.onTouchEvent(event);
            long held = event.getEventTime() - event.getDownTime();
            float dx = event.getX() - x0, dy = event.getY() - y0;
            int drag = Math.max(app.d(8), ViewConfiguration.get(app).getScaledTouchSlop());
            if ((action == MotionEvent.ACTION_POINTER_DOWN || action == MotionEvent.ACTION_MOVE && event.getPointerCount() > 1)
                || action == MotionEvent.ACTION_MOVE && held < ViewConfiguration.getLongPressTimeout()
                   && Math.abs(dx) > drag && Math.abs(dx) > Math.abs(dy) * 1.12f) {
                MotionEvent cancel = MotionEvent.obtain(event);
                cancel.setAction(MotionEvent.ACTION_CANCEL);
                super.onTouchEvent(cancel);
                cancel.recycle();
                claimed = true; app.touch(event); return true;
            }
            boolean accepted = super.onTouchEvent(event);
            if (action == MotionEvent.ACTION_UP && activeMode == null
                && event.getDownTime() > lastSelectionClosed
                && held < ViewConfiguration.getLongPressTimeout() && Math.abs(dx) < app.d(12) && Math.abs(dy) < app.d(12)) {
                app.handleReaderTap(event.getX(), event.getY(), getWidth());
                return true;
            }
            return accepted;
        }
    }

    private final class SelectionCallback extends ActionMode.Callback2 {
        private final WebView view;
        private final ActionMode.Callback delegate;
        SelectionCallback(WebView view, ActionMode.Callback delegate) { this.view = view; this.delegate = delegate; }
        private void prepare(Menu menu) {
            // Keep Android's native Copy and Select all. Never offer imported-book text to external search/translation.
            for (int i = menu.size()-1; i >= 0; i--) {
                MenuItem item = menu.getItem(i);
                android.content.Intent intent = item.getIntent();
                if (intent != null && (android.content.Intent.ACTION_PROCESS_TEXT.equals(intent.getAction())
                    || android.content.Intent.ACTION_WEB_SEARCH.equals(intent.getAction())
                    || android.content.Intent.ACTION_SEND.equals(intent.getAction()))) menu.removeItem(item.getItemId());
            }
            if (menu.findItem(HIGHLIGHT) == null) menu.add(0, HIGHLIGHT, 110, "Highlight");
            if (menu.findItem(NOTE) == null) menu.add(0, NOTE, 111, "Add note");
            if (menu.findItem(BOOKMARK) == null) menu.add(0, BOOKMARK, 112, "Bookmark passage");
        }
        @Override public boolean onCreateActionMode(ActionMode mode, Menu menu) {
            if (!delegate.onCreateActionMode(mode, menu)) return false;
            activeMode = mode;
            prepare(menu);
            return true;
        }
        @Override public boolean onPrepareActionMode(ActionMode mode, Menu menu) {
            delegate.onPrepareActionMode(mode, menu); prepare(menu); return true;
        }
        @Override public boolean onActionItemClicked(ActionMode mode, MenuItem item) {
            int id = item.getItemId();
            if (id == HIGHLIGHT || id == NOTE || id == BOOKMARK) {
                capture(view, mode, id == NOTE ? "note" : id == BOOKMARK ? "bookmark" : "highlight");
                return true;
            }
            return delegate.onActionItemClicked(mode, item);
        }
        @Override public void onDestroyActionMode(ActionMode mode) {
            if (activeMode == mode) { activeMode = null; lastSelectionClosed = SystemClock.uptimeMillis(); }
            delegate.onDestroyActionMode(mode);
        }
        @Override public void onGetContentRect(ActionMode mode, View view, android.graphics.Rect rect) {
            if (delegate instanceof ActionMode.Callback2)
                ((ActionMode.Callback2) delegate).onGetContentRect(mode, view, rect);
            else super.onGetContentRect(mode, view, rect);
        }
    }

    boolean dismissSelection() {
        if (activeMode == null) return false;
        ActionMode mode = activeMode;
        activeMode = null; lastSelectionClosed = SystemClock.uptimeMillis();
        mode.finish(); return true;
    }

    private void capture(WebView view, ActionMode mode, String kind) {
        JSONObject active = app.book;
        int section = app.page;
        long generation = app.loadGeneration;
        if (active == null || view != app.web || section < 0 || section >= app.chapters.size()) return;
        String path = app.archivePath(app.chapters.get(section));
        view.evaluateJavascript("window.soulGetSelection ? window.soulGetSelection() : null", value -> {
            if (app.book != active || app.web != view || app.page != section || generation != app.loadGeneration || app.returningToLibrary) return;
            try {
                JSONObject anchor = new JSONObject(value == null ? "" : value);
                int start = anchor.optInt("start", -1), end = anchor.optInt("end", -1);
                String sig = anchor.optString("sig"), quote = anchor.optString("quote").trim();
                if (anchor.optInt("v") != 1 || start < 0 || end <= start || end - start > 16000
                    || end > 32 * 1024 * 1024 || !sig.matches("[a-f0-9]{1,8}") || quote.isEmpty() || quote.length() > 360) {
                    message("Select a passage of text first");
                    return;
                }
                JSONObject row = record("epub", kind, section, start, end, sig, quote);
                put(row, "path", path);
                mode.finish();
                if ("note".equals(kind)) editNote(active, row, false);
                else append(active, row);
            } catch (Exception ignored) { message("Select a passage of text first"); }
        });
    }

    private static JSONObject record(String format, String kind, int section, int start, int end, String sig, String quote) {
        JSONObject row = new JSONObject();
        put(row, "id", UUID.randomUUID().toString());
        put(row, "v", 1); put(row, "format", format); put(row, "kind", kind); put(row, "section", section);
        put(row, "start", start); put(row, "end", end); put(row, "sig", sig);
        put(row, "quote", trim(quote, 360));
        return row;
    }

    private void append(JSONObject active, JSONObject row) {
        if (app.book != active) return;
        JSONArray rows = entries(active);
        if (rows.length() >= 1500) { message("Remove a saved passage before adding another"); return; }
        for (int i=0;i<rows.length();i++) {
            JSONObject old=rows.optJSONObject(i);
            if (old != null && !"note".equals(row.optString("kind")) && old.optString("kind").equals(row.optString("kind"))
                && old.optString("format").equals(row.optString("format")) && old.optInt("section") == row.optInt("section")
                && old.optString("path").equals(row.optString("path")) && old.optInt("start") == row.optInt("start")
                && old.optInt("end") == row.optInt("end") && old.optString("sig").equals(row.optString("sig"))) {
                message("Passage already saved"); return;
            }
        }
        rows.put(row); put(active, KEY, rows); app.save(); refresh();
        message("note".equals(row.optString("kind")) ? "Passage note saved" :
            "bookmark".equals(row.optString("kind")) ? "Passage bookmarked" : "Passage highlighted");
    }

    private void editNote(JSONObject active, JSONObject row, boolean existing) {
        EditText field = new EditText(app);
        field.setMinLines(3); field.setGravity(android.view.Gravity.TOP);
        field.setHint("Write a note"); field.setText(row.optString("note"));
        field.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(10000)});
        AlertDialog.Builder dialog = new AlertDialog.Builder(app, app.resolvedPaper()<2 ?
            android.R.style.Theme_Material_Light_Dialog_Alert : android.R.style.Theme_Material_Dialog_Alert)
            .setTitle(existing?"Passage note":"Add passage note").setMessage(row.optString("quote")).setView(field)
            .setNegativeButton("Cancel", null)
            .setPositiveButton("Save", (d, which) -> {
                if (app.book != active) return;
                String note = field.getText().toString().trim();
                if (note.isEmpty()) { message("No note saved"); return; }
                put(row, "note", note);
                if (existing) { app.save(); refresh(); } else append(active, row);
            });
        if (existing) dialog.setNeutralButton("Go to passage", (d,w)->navigate(row));
        dialog.show();
    }

    private void message(String text) { Toast.makeText(app, text, Toast.LENGTH_SHORT).show(); }
    private void refresh() { if (app.web != null && app.paginationReady) app.web.evaluateJavascript(
        "if(window.soulSetAnnotations)window.soulSetAnnotations("+chapterRows()+")",null); app.sendReaderPanel(); }
    private static JSONArray entries(JSONObject book) {
        JSONArray rows=book.optJSONArray(KEY);return rows==null?new JSONArray():rows;
    }

    String chapterRows() {
        JSONArray result = new JSONArray();
        if (app.book == null || app.web == null || app.page < 0 || app.page >= app.chapters.size()) return "[]";
        String path = app.archivePath(app.chapters.get(app.page));
        JSONArray rows = entries(app.book);
        for (int i=0;i<rows.length()&&result.length()<500;i++) {
            JSONObject row = rows.optJSONObject(i);
            if (row != null && "epub".equals(row.optString("format")) && path.equals(row.optString("path"))) result.put(row);
        }
        return result.toString();
    }

    String takeAnchor() {
        JSONObject target = pending;
        pending = null;
        boolean same = app.book == pendingBook;
        pendingBook = null;
        return target != null && same ? target.toString() : "null";
    }

    void resetPending() { pending = pendingBook = null; }
    JSONArray panelRows() {
        JSONArray data = new JSONArray();
        if (app.book == null) return data;
        JSONArray entries=entries(app.book);
        for (int i=entries.length()-1;i>=0&&data.length()<500;i--) {
            JSONObject row=entries.optJSONObject(i);
            if (row==null) continue;
            JSONObject view=new JSONObject();
            for (String k:new String[]{"id","kind","quote","note"}) put(view,k,row.optString(k));
            int section=row.optInt("section",-1);
            put(view,"label","pdf".equals(row.optString("format")) ? "Page "+(section+1) :
                section>=0&&section<app.titles.size()?app.titles.get(section):"Saved passage");
            data.put(view);
        }
        return data;
    }

    private JSONObject find(String id) {
        if (app.book==null || id==null || id.length()>50) return null;
        JSONArray rows=entries(app.book);
        for (int i=0;i<rows.length();i++) { JSONObject row=rows.optJSONObject(i);if(row!=null&&id.equals(row.optString("id")))return row; }
        return null;
    }

    void open(String id) {
        JSONObject row=find(id);
        if(row==null)return;
        if ("note".equals(row.optString("kind"))) editNote(app.book,row,true);
        else navigate(row);
    }

    void remove(String id) {
        JSONObject row = find(id), active = app.book;
        if (row==null) return;
        new AlertDialog.Builder(app).setTitle("Remove saved passage?").setNegativeButton("Cancel",null)
            .setPositiveButton("Remove",(d,w)->{
                if (app.book!=active) return;
                JSONArray rows=entries(active);
                for(int i=0;i<rows.length();i++)if(rows.optJSONObject(i)==row){rows.remove(i);break;}
                app.save();refresh();
            }).show();
    }

    private void navigate(JSONObject row) {
        if(app.book==null)return;
        if("pdf".equals(row.optString("format"))) {
            int position=row.optInt("section",-1);
            if(app.pdf==null||position<0||position>=app.titles.size()){message("That saved page is no longer available");return;}
            app.dismissSheet();app.page=position;app.pendingPageOffset=0;app.turnDirection=0;app.loadPage();
            showPdfText();
            return;
        }
        if(app.web==null)return;
        String path=row.optString("path");int section=-1;
        for(int i=0;i<app.chapters.size();i++)if(path.equals(app.archivePath(app.chapters.get(i)))){section=i;break;}
        if(section<0){message("That saved passage is no longer in this book");return;}
        app.dismissSheet();app.clearChapterHold();app.queuedTurn=0;app.turnDirection=0;app.pendingAnchor="";
        pending=row;pendingBook=app.book;app.page=section;app.column=0;app.pendingPageOffset=0;
        app.loadPage();
    }

    void showPdfText() {
        if(app.pdf==null||app.folder==null||app.book==null)return;
        final JSONObject active=app.book;final int page=app.page;
        final File pdf=new File(app.folder,"book.pdf");
        if(Build.VERSION.SDK_INT<35) {
            message("PDF text selection requires Android 15 or newer");
            return;
        }
        app.indexWorker.execute(()->{
            PdfPageText.Page data;
            try{data=PdfPageText.read(pdf,page);}catch(Exception e){data=PdfPageText.unavailable(page);}
            final PdfPageText.Page shown=data;
            app.runOnUiThread(()->{
                if(app.book!=active||app.page!=page||app.pdf==null||app.isFinishing()||app.returningToLibrary)return;
                ArrayList<PdfPageText.Anchor> saved=new ArrayList<>();JSONArray rows=entries(active);
                for(int i=0;i<rows.length();i++){
                    JSONObject row=rows.optJSONObject(i);
                    if(row==null||!"pdf".equals(row.optString("format"))||row.optInt("section",-1)!=page||!"highlight".equals(row.optString("kind")))continue;
                    saved.add(new PdfPageText.Anchor(page,row.optInt("start"),row.optInt("end"),row.optString("pdfExactQuote",row.optString("quote"))));
                }
                PdfPageText.show(app,shown,app.resolvedPaper()<2,app.fg,app.muted,app.resolvedPaper()<2?0x66f0b93f:0x77b57d31,saved,
                    (anchor,kind)->{
                        if(app.book!=active||app.page!=page)return;
                        JSONObject row=record("pdf",kind,page,anchor.start,anchor.end,Integer.toHexString(anchor.quote.hashCode()),anchor.quote);
                        put(row,"pdfExactQuote",anchor.quote);
                        if("note".equals(kind)) editNote(active,row,false);else append(active,row);
                    });
            });
        });
    }

    private static String trim(String value,int limit) { return value.length()>limit?value.substring(0,limit):value; }
    private static void put(JSONObject o,String k,Object v){try{o.put(k,v);}catch(Exception e){throw new IllegalArgumentException(k,e);}}
}
