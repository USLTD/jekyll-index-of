/* Keep client code usable without modules, polyfills or modern array APIs. */
(function () {
    function byId(id) { return document.getElementById(id); }
    function on(el, event, fn) {
        if (el.addEventListener) el.addEventListener(event, fn, false);
        else el.attachEvent('on' + event, fn);
    }
    function cancel(event) {
        if (event.preventDefault) event.preventDefault();
        event.returnValue = false;
    }
    function setText(el, value) {
        if (typeof el.textContent === 'string') el.textContent = value;
        else el.innerText = value;
    }
    function initListing() {
        var table = byId('dirTable'), body = byId('fileList'), input = byId('fileFilter');
        var clear = byId('clearFilter'), count = byId('resultCount'), noMatches = byId('noMatches');
        if (!table || !body || !input) return;
        var headers = table.getElementsByTagName('th'), rows = [], i, lastFilter = null;
        var column = 0, order = 1;
        for (i = 0; i < body.rows.length; i++) {
            var tr = body.rows[i], cells = tr.cells;
            rows.push({
                element: tr,
                label: (cells[0].textContent || cells[0].innerText || '').toLowerCase(),
                keys: [i, cells[1].getAttribute('data-sort'), +cells[2].getAttribute('data-sort')],
                shown: true
            });
        }
        function filter() {
            var term = input.value.toLowerCase(), n = 0, j, row, visible;
            if (term === lastFilter) return;
            lastFilter = term;
            clear.style.display = term ? 'block' : 'none';
            for (j = 0; j < rows.length; j++) {
                row = rows[j];
                visible = row.label.indexOf(term) !== -1;
                if (visible !== row.shown) {
                    row.element.style.display = visible ? '' : 'none';
                    row.shown = visible;
                }
                if (visible) n++;
            }
            noMatches.style.display = n ? 'none' : 'block';
            table.style.display = n ? '' : 'none';
            setText(count, (term ? n + ' of ' : '') + rows.length + (rows.length === 1 ? ' item' : ' items'));
        }
        function reset() {
            input.value = '';
            filter();
            input.focus();
        }
        function enableSort(index) {
            var head = headers[index], button = head.getElementsByTagName('button')[0];
            button.disabled = false;
            on(button, 'click', function () {
                var j;
                order = index === column ? -order : 1;
                column = index;
                for (j = 0; j < headers.length; j++) {
                    headers[j].removeAttribute('aria-sort');
                    headers[j].className = '';
                }
                head.className = order === 1 ? 'sort-asc' : 'sort-desc';
                head.setAttribute('aria-sort', order === 1 ? 'ascending' : 'descending');
                rows.sort(function (a, b) {
                    var x = a.keys[index], y = b.keys[index];
                    return x === y ? a.keys[0] - b.keys[0] : (x < y ? -order : order);
                });
                // Detach the body once. Do not rebuild links or lose the active filter.
                table.removeChild(body);
                for (j = 0; j < rows.length; j++) body.appendChild(rows[j].element);
                table.appendChild(body);
            });
        }
        for (i = 0; i < headers.length; i++) enableSort(i);
        on(input, 'input', filter);
        on(input, 'keyup', filter);
        on(input, 'change', filter);
        on(input, 'paste', function () { setTimeout(filter, 0); });
        on(clear, 'click', reset);
        on(window, 'pageshow', filter);
        filter();
        byId('directory').className += ' interactive';
    }
    function initDialog() {
        var dialog = byId('urlConfirmModal');
        if (!dialog) return;
        var stop = byId('urlConfirmCancel'), open = byId('urlConfirmProceed');
        var listing = byId('directory'), previous = null, links = listing.getElementsByTagName('a'), i;
        function close() {
            dialog.style.display = 'none';
            listing.removeAttribute('inert');
            listing.removeAttribute('aria-hidden');
            if (previous) previous.focus();
            previous = null;
        }
        function confirmLink(link) {
            on(link, 'click', function (ev) {
                cancel(ev || window.event);
                previous = link;
                setText(byId('modalTarget'), link.href);
                open.href = link.href;
                dialog.style.display = 'block';
                stop.focus();
                listing.setAttribute('inert', '');
                listing.setAttribute('aria-hidden', 'true');
            });
        }
        for (i = 0; i < links.length; i++) {
            if (links[i].getAttribute('data-non-http') === 'true') confirmLink(links[i]);
        }
        on(stop, 'click', close);
        on(open, 'click', function () { setTimeout(close, 0); });
        on(dialog, 'click', function (ev) {
            ev = ev || window.event;
            if ((ev.target || ev.srcElement) === dialog) close();
        });
        on(document, 'keydown', function (ev) {
            if (!previous) return;
            ev = ev || window.event;
            if (ev.key === 'Escape' || ev.keyCode === 27) { cancel(ev); close(); }
            else if (ev.key === 'Tab' || ev.keyCode === 9) {
                cancel(ev);
                (document.activeElement === stop ? open : stop).focus();
            }
        });
    }
    if (document.getElementById && (document.addEventListener || document.attachEvent)) {
        initListing();
        initDialog();
    }
}());
