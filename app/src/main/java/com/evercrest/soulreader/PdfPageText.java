package com.evercrest.soulreader;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.pdf.PdfRenderer;
import android.graphics.pdf.content.PdfPageTextContent;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.BackgroundColorSpan;
import android.view.ActionMode;
import android.view.Menu;
import android.view.MenuItem;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.IOException;
import java.util.List;

/** Local selection of text actually embedded in one PDF page, not OCR or a visual PDF rewrite. */
final class PdfPageText {
    private static final int MAX_CHARS = 160000;
    private static final int HIGHLIGHT = 0x534f01, NOTE = 0x534f02, BOOKMARK = 0x534f03;
    private static final String UNSUPPORTED = "PDF text selection requires Android 15 or newer.";
    private static final String EMPTY = "This PDF page has no selectable text. Scanned pages need OCR, which is not available here.";
    private PdfPageText() {}

    static boolean supported() {
        return Build.VERSION.SDK_INT >= 35;
    }

    static final class Page {
        final int index; // zero-based PDF page, not EPUB chapter or screen column
        final String text;
        private final String message;

        private Page(int index, String text, String message) {
            this.index = index;
            this.text = text;
            this.message = message;
        }

        boolean hasText() { return message == null; }

        Anchor anchor(int a, int b) {
            int start = Math.min(a, b), end = Math.max(a, b);
            if (!hasText() || start < 0 || end > text.length() || start >= end) return null;
            if (start > 0 && Character.isLowSurrogate(text.charAt(start))
                    && Character.isHighSurrogate(text.charAt(start - 1))) start--;
            if (end < text.length() && Character.isHighSurrogate(text.charAt(end - 1))
                    && Character.isLowSurrogate(text.charAt(end))) end++;
            String quote = text.substring(start, end);
            if (!visibleText(quote)) return null;
            return new Anchor(index, start, end, quote);
        }

        boolean contains(Anchor anchor) {
            return anchor != null && index == anchor.page && anchor.start >= 0
                    && anchor.start < anchor.end && anchor.end <= text.length()
                    && anchor.quote != null && anchor.quote.length() == anchor.end - anchor.start
                    && text.regionMatches(anchor.start, anchor.quote, 0, anchor.quote.length());
        }
    }

    /** UTF-16 range in this extractor's text surface, NOT a platform PDF text index or page box. */
    static final class Anchor {
        final int page, start, end;
        final String quote;
        Anchor(int page, int start, int end, String quote) {
            this.page = page;
            this.start = start;
            this.end = end;
            this.quote = quote;
        }
    }

    interface OnAction {
        void selected(Anchor anchor, String kind);
    }

    private static String selectionKind(int id) {
        if (id == HIGHLIGHT) return "highlight";
        if (id == NOTE) return "note";
        if (id == BOOKMARK) return "bookmark";
        return null;
    }

    static Page unsupported(int index) { return new Page(index, "", UNSUPPORTED); }
    static Page unavailable(int index) { return new Page(index, "", "Couldn’t read the embedded text on this PDF page."); }

    /** Off-thread. Uses a separate read-only renderer: does not interfere with the bitmap page. */
    static Page read(File pdf, int index) throws IOException {
        if (!supported()) return unsupported(index);
        return Api35.read(pdf, index);
    }

    // Isolate API 35 types from the class invoked at startup on Android 8–14.
    @android.annotation.TargetApi(35)
    private static final class Api35 {
        static Page read(File pdf, int index) throws IOException {
            try (PdfRenderer renderer = open(pdf); PdfRenderer.Page page = renderer.openPage(index)) {
                StringBuilder plain = new StringBuilder();
                for (PdfPageTextContent block : page.getTextContents()) {
                    String text = block.getText();
                    if (!visibleText(text)) continue;
                    int separator = plain.length() == 0 ? 0 : 1;
                    if (text.length() > MAX_CHARS - plain.length() - separator) {
                        return new Page(index, "", "This PDF page contains too much text to open in reading selection.");
                    }
                    if (separator != 0) plain.append('\n');
                    plain.append(text);
                }
                return plain.length() == 0 ? new Page(index, "", EMPTY) : new Page(index, plain.toString(), null);
            }
        }
    }

    private static boolean visibleText(String text) {
        for (int i = 0, n = text == null ? 0 : text.length(); i < n; i++) {
            char c = text.charAt(i);
            if (!Character.isWhitespace(c) && !Character.isSpaceChar(c) && !Character.isISOControl(c)) return true;
        }
        return false;
    }

    private static PdfRenderer open(File file) throws IOException {
        ParcelFileDescriptor fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
        try {
            return new PdfRenderer(fd); // renderer owns fd on success
        } catch (IOException | RuntimeException e) {
            try { fd.close(); } catch (IOException suppressed) { e.addSuppressed(suppressed); }
            throw e;
        }
    }

    /** Main thread. Null callback leaves the Android native Copy/Select All actions. */
    static void show(Activity activity, Page page, boolean light, int fg, int muted, int highlight,
                     List<Anchor> savedHighlights, OnAction onAction) {
        if (activity.isFinishing() || activity.isDestroyed()) return;
        if (!page.hasText()) {
            Toast.makeText(activity, page.message, Toast.LENGTH_LONG).show();
            return;
        }
        float density = activity.getResources().getDisplayMetrics().density;
        int padding = Math.round(20 * density);
        LinearLayout body = new LinearLayout(activity);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(padding, Math.round(5 * density), padding, padding / 2);
        TextView instruction = new TextView(activity);
        instruction.setText(onAction == null ? "Touch and hold to select and copy."
                : "Touch and hold to copy, highlight, add a note, or bookmark a passage. Highlights appear here, not on the PDF page.");
        instruction.setTextColor(muted);
        instruction.setTextSize(13);
        body.addView(instruction);
        ScrollView scroll = new ScrollView(activity);
        scroll.setClipToPadding(false);
        scroll.setPadding(0, Math.round(12 * density), 0, 0);
        int available = activity.getResources().getDisplayMetrics().heightPixels;
        scroll.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                Math.min(Math.round(480 * density), Math.round(available * .53f))));
        TextView content = new TextView(activity);
        content.setTextColor(fg);
        content.setTextSize(17);
        content.setLineSpacing(Math.round(3 * density), 1f);
        SpannableString sp = new SpannableString(page.text);
        if (savedHighlights != null) for (Anchor anchor : savedHighlights) {
            if (page.contains(anchor)) sp.setSpan(new BackgroundColorSpan(highlight),
                    anchor.start, anchor.end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        content.setText(sp, TextView.BufferType.SPANNABLE);
        content.setTextIsSelectable(true);
        scroll.addView(content, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        body.addView(scroll);
        int theme = light ? android.R.style.Theme_Material_Light_Dialog_Alert : android.R.style.Theme_Material_Dialog_Alert;
        AlertDialog dialog = new AlertDialog.Builder(activity, theme)
                .setTitle("Page " + (page.index + 1) + " text")
                .setView(body).setPositiveButton("Close", null).create();
        if (onAction != null) content.setCustomSelectionActionModeCallback(new ActionMode.Callback() {
            @Override public boolean onCreateActionMode(ActionMode mode, Menu menu) {
                menu.add(Menu.NONE, HIGHLIGHT, 20, "Highlight").setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM);
                menu.add(Menu.NONE, NOTE, 21, "Add note").setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM);
                menu.add(Menu.NONE, BOOKMARK, 22, "Bookmark passage").setShowAsAction(MenuItem.SHOW_AS_ACTION_IF_ROOM);
                return true;
            }
            @Override public boolean onPrepareActionMode(ActionMode mode, Menu menu) { return false; }
            @Override public boolean onActionItemClicked(ActionMode mode, MenuItem item) {
                int id = item.getItemId();
                String kind = selectionKind(id);
                if (kind == null) return false; // leave Copy to Android.
                Anchor anchor = page.anchor(content.getSelectionStart(), content.getSelectionEnd());
                if (anchor == null) return true;
                mode.finish();
                if (id == NOTE) dialog.dismiss();
                else if (id == HIGHLIGHT) {
                    CharSequence value = content.getText();
                    if (value instanceof android.text.Spannable) {
                        ((android.text.Spannable) value).setSpan(new BackgroundColorSpan(highlight),
                                anchor.start, anchor.end, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                    }
                }
                onAction.selected(anchor, kind);
                return true;
            }
            @Override public void onDestroyActionMode(ActionMode mode) {}
        });
        dialog.show();
    }
}
