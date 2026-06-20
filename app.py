import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
import time
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache configuration
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_DURATION = 300  # 5 minutes in seconds
_cache = {
    "data": None,
    "last_updated": 0
}

def clean_whitespace(text):
    if not text:
        return ""
    return re.sub(r'\s+', ' ', text).strip()

def strip_html(html_str):
    # Replace common block/line-break elements with spaces
    html_str = re.sub(r'(?i)<(p|br|h1|h2|h3|h4|div|li|tr|ul)[^>]*>', ' ', html_str)
    # Strip all other HTML tags
    text = re.sub(r'<[^>]+>', '', html_str)
    # Unescape common HTML entities
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&#39;', "'")
    return clean_whitespace(text)

def split_updates_from_html(content_html, date_str, entry_link):
    """
    Parses the CDATA html content from the feed.
    The feed content has sections separated by <h3>Type of update</h3>.
    E.g.
    <h3>Feature</h3>
    <p>Some text</p>
    """
    if not content_html:
        return []
        
    parts = re.split(r'(?i)<h3>', content_html)
    updates = []
    
    # Generate a base ID for this day using the date
    # Format: June_17_2026 -> june-17-2026
    date_id = re.sub(r'[^a-zA-Z0-9]', '-', date_str.lower())
    
    idx = 0
    for part in parts:
        part = part.strip()
        if not part:
            continue
            
        subparts = re.split(r'(?i)</h3>', part, maxsplit=1)
        if len(subparts) == 2:
            update_type = clean_whitespace(subparts[0])
            update_content = subparts[1].strip()
        else:
            update_type = "Update"
            update_content = subparts[0].strip()
            
        # Clean plain text version for tweeting
        plain_text = strip_html(update_content)
        
        # Limit tweet length for preview, but keep it neat
        tweet_summary = plain_text
        if len(tweet_summary) > 200:
            tweet_summary = tweet_summary[:197] + "..."
            
        # Clean type for badge styling
        type_clean = update_type.lower()
        
        idx += 1
        updates.append({
            "id": f"{date_id}-{idx}",
            "date": date_str,
            "type": update_type,
            "type_clean": type_clean,
            "html": update_content,
            "plain_text": plain_text,
            "tweet_summary": tweet_summary,
            "link": entry_link
        })
        
    return updates

def fetch_and_parse_feed():
    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
            
        root = ET.fromstring(xml_data)
        namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
        
        all_updates = []
        for entry in root.findall('atom:entry', namespaces):
            title = entry.find('atom:title', namespaces)
            date_str = title.text.strip() if title is not None else ""
            
            # Find link
            link_elem = entry.find("atom:link[@rel='alternate']", namespaces)
            if link_elem is None:
                link_elem = entry.find("atom:link", namespaces)
            entry_link = link_elem.attrib.get('href', '') if link_elem is not None else ''
            
            # Find content
            content_elem = entry.find('atom:content', namespaces)
            content_html = content_elem.text if content_elem is not None else ""
            
            # Split into individual updates
            day_updates = split_updates_from_html(content_html, date_str, entry_link)
            all_updates.extend(day_updates)
            
        return all_updates, None
    except Exception as e:
        return None, str(e)

def get_release_notes(force=False):
    current_time = time.time()
    # Return cache if available and fresh
    if not force and _cache["data"] is not None and (current_time - _cache["last_updated"] < CACHE_DURATION):
        return _cache["data"], None, True
        
    data, error = fetch_and_parse_feed()
    if data is not None:
        _cache["data"] = data
        _cache["last_updated"] = current_time
        return data, None, False
    else:
        # Fallback to expired cache if fetch fails
        if _cache["data"] is not None:
            return _cache["data"], f"Failed to fetch fresh feed ({error}). Showing cached version.", True
        return None, f"Failed to fetch feed: {error}", False

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_notes_api():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    notes, error, cached = get_release_notes(force=force_refresh)
    
    if error and not notes:
        return jsonify({"success": False, "error": error}), 500
        
    return jsonify({
        "success": True,
        "notes": notes,
        "cached": cached,
        "last_updated": datetime.fromtimestamp(_cache["last_updated"]).strftime("%Y-%m-%d %H:%M:%S") if _cache["last_updated"] else "Never",
        "warning": error if error else None
    })

if __name__ == '__main__':
    # Ensure port is an integer and default to 5000
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)
