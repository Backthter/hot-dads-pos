//! Reading and writing the replicated tables, shared by cloud sync and the
//! standby link.
//!
//! Both move the same tables in the same order with the same per-table write
//! rule, and the day they disagree is the day a standby and the cloud hold
//! different shops. So there is one copy: `sync.rs` (the laptop's cloud
//! client) and `link.rs` (laptop to phone) both call into this module, and
//! neither keeps its own list of tables or its own INSERT builder.

use rusqlite::Connection;

/// How a table's rows are written when they arrive from the other side.
///
/// This is a property of the table, not of the sync run, because the two kinds
/// of table mean different things by "the other device has a copy of this row".
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum WriteStrategy {
    /// Current-state tables. The row is the latest version of a mutable thing,
    /// so the incoming copy wins and rows that have gone are cleared first.
    /// This is what every table did before the strategy was made per-table.
    Replace,
    /// Append-only logs. Rows are immutable once written and nothing ever
    /// deletes one, so the two copies converge by union: never cleared, never
    /// replaced, and a stale copy from a lagging device cannot overwrite or
    /// remove a good row. See docs/03-INVARIANTS.md, invariant 1.
    Append,
}

pub(crate) struct SyncTable {
    pub(crate) name: &'static str,
    pub(crate) strategy: WriteStrategy,
}

const fn replace(name: &'static str) -> SyncTable {
    SyncTable { name, strategy: WriteStrategy::Replace }
}

const fn append(name: &'static str) -> SyncTable {
    SyncTable { name, strategy: WriteStrategy::Append }
}

/// What replicates, in dependency order.
///
/// Order matters. These rows carry foreign keys that are not declared as
/// constraints, so nothing stops a child arriving before its parent — it simply
/// points at nothing afterwards, silently.
pub(crate) const SYNC_TABLES: &[SyncTable] = &[
    replace("menu_items"),
    replace("app_categories"),
    // Sessions before orders: orders carry a session_id, and a till that syncs
    // the orders without the sessions shows tickets pointing at nothing, with
    // every session-scoped figure silently empty.
    // Events before sessions, for the same reason: a session carries an
    // event_id. Its position is load-bearing and 1C-ii-a left it alone. The
    // columns are read per table by `get_table_columns`, so the planned dates
    // and venue added that phase replicate with no change here.
    replace("trading_events"),
    replace("trading_sessions"),
    replace("cost_entries"),
    replace("orders"),
    replace("order_items"),
    replace("parked_sessions"),
    replace("parked_session_cart_items"),
    // Stock items before the ledger and the recipes, both of which reference
    // them by id.
    replace("stock_items"),
    // The ledger. Without it a synced device receives stock *levels* but not
    // the movements that produced them, so food cost, purchases, shrinkage,
    // turnover, dead stock and consumption rate are all wrong or empty on any
    // device that was not the one doing the stocking.
    append("stock_movements"),
    replace("stock_assignments"),
    // Nothing references these two, so they go last.
    append("inventory_snapshots"),
    append("oversell_events"),
    replace("app_state"),
];

/// What the writer does with a table that arrives with no rows.
///
/// The two callers mean different things by "empty". The cloud can answer
/// empty because it has never been filled, and clearing a till on that answer
/// would wipe a real shop, so cloud download skips. A link snapshot is read
/// from a live till a moment ago and is the whole state, so an empty table is
/// a fact and the standby clears its copy.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum EmptyTable {
    // Cloud download's rule; the phone has no cloud download compiled in.
    #[cfg_attr(mobile, allow(dead_code))]
    Skip,
    Clear,
}

pub(crate) fn read_table_data(conn: &Connection, table: &str) -> Result<Vec<Vec<serde_json::Value>>, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT * FROM [{table}]"))
        .map_err(|e| format!("Failed to prepare SELECT from {table}: {e}"))?;

    let col_count = stmt.column_count();
    let mut rows = Vec::new();

    let row_iter = stmt
        .query_map([], |row| {
            let mut values = Vec::new();
            for i in 0..col_count {
                let val = match row.get_ref(i) {
                    Ok(rusqlite::types::ValueRef::Null) => serde_json::Value::Null,
                    Ok(rusqlite::types::ValueRef::Integer(n)) => serde_json::json!(n),
                    Ok(rusqlite::types::ValueRef::Real(f)) => serde_json::json!(f),
                    Ok(rusqlite::types::ValueRef::Text(s)) => {
                        let s = std::str::from_utf8(s).unwrap_or("");
                        serde_json::Value::String(s.to_string())
                    }
                    Ok(rusqlite::types::ValueRef::Blob(_)) => {
                        serde_json::Value::String("[blob]".to_string())
                    }
                    Err(_) => serde_json::Value::Null,
                };
                values.push(val);
            }
            Ok(values)
        })
        .map_err(|e| format!("Failed to query {table}: {e}"))?;

    for row in row_iter {
        rows.push(row.map_err(|e| format!("Failed to read row from {table}: {e}"))?);
    }

    Ok(rows)
}

pub(crate) fn get_table_columns(conn: &Connection, table: &str) -> Result<Vec<String>, String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info([{table}])"))
        .map_err(|e| format!("Failed to get schema for {table}: {e}"))?;

    let cols = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| format!("Failed to read schema for {table}: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed to read column names for {table}: {e}"))?;

    Ok(cols)
}

fn escape_sql_string(s: &str) -> String {
    s.replace('\'', "''")
}

/// `INSERT OR REPLACE` for current-state tables, `INSERT OR IGNORE` for the
/// append-only ones — the row is already there and is immutable, so the
/// incoming copy has nothing to add and must not overwrite it.
fn insert_verb(strategy: WriteStrategy) -> &'static str {
    match strategy {
        WriteStrategy::Replace => "INSERT OR REPLACE",
        WriteStrategy::Append => "INSERT OR IGNORE",
    }
}

// Cloud upload's statement builder; unused on the phone, which never uploads.
#[cfg_attr(mobile, allow(dead_code))]
pub(crate) fn row_to_insert_sql(
    table: &str,
    strategy: WriteStrategy,
    columns: &[String],
    row: &[serde_json::Value],
) -> String {
    let col_names: Vec<String> = columns.iter().map(|c| format!("[{}]", c)).collect();
    let col_list = col_names.join(", ");

    let vals: Vec<String> = row
        .iter()
        .map(|v| match v {
            serde_json::Value::Null => "NULL".to_string(),
            serde_json::Value::Number(n) => n.to_string(),
            serde_json::Value::String(s) => format!("'{}'", escape_sql_string(s)),
            serde_json::Value::Bool(b) => (if *b { "1" } else { "0" }).to_string(),
            serde_json::Value::Array(arr) => format!(
                "'{}'",
                escape_sql_string(&serde_json::to_string(&arr).unwrap_or_default())
            ),
            serde_json::Value::Object(obj) => format!(
                "'{}'",
                escape_sql_string(&serde_json::to_string(&obj).unwrap_or_default())
            ),
        })
        .collect();

    format!(
        "{} INTO [{}] ({}) VALUES ({});",
        insert_verb(strategy),
        table,
        col_list,
        vals.join(", ")
    )
}

/// The strategy declared for a table in `SYNC_TABLES`.
///
/// Defaults to `Replace` for a name that is not in the list, which is the
/// behaviour every table had before strategies existed. Nothing outside the
/// list is ever passed here in practice — the responses being written back are
/// built from `SYNC_TABLES` in the first place.
pub(crate) fn strategy_for(table: &str) -> WriteStrategy {
    SYNC_TABLES
        .iter()
        .find(|t| t.name == table)
        .map(|t| t.strategy)
        .unwrap_or(WriteStrategy::Replace)
}

pub(crate) fn write_rows(
    conn: &Connection,
    table_responses: &[(String, Vec<serde_json::Value>, Vec<String>)],
    empty: EmptyTable,
) -> Result<(u64, Vec<String>), String> {
    let mut total_rows = 0u64;
    let mut details = Vec::new();
    for (table, rows, columns) in table_responses {
        let strategy = strategy_for(table);
        if rows.is_empty() {
            // A snapshot is the whole state, so a current-state table that
            // arrives empty *is* empty: the last parked cart was taken, and the
            // standby must lose it too. An append-only table is never cleared.
            if empty == EmptyTable::Clear && strategy == WriteStrategy::Replace {
                conn.execute(&format!("DELETE FROM [{}]", table), [])
                    .map_err(|e| format!("Failed to clear {table}: {e}"))?;
                details.push(format!("{table}: cleared"));
            }
            continue;
        }
        let col_names: Vec<String> = columns.iter().map(|c| format!("[{}]", c)).collect();

        // Clearing first is how a current-state table takes the cloud copy as
        // authoritative. An append-only table must not be cleared: its rows are
        // immutable and nothing deletes one, so a download from a device that
        // has not seen today's movements would otherwise wipe them. Merging by
        // union is the correct semantics for an immutable log, and it needs no
        // conflict resolution.
        if strategy == WriteStrategy::Replace {
            conn.execute(&format!("DELETE FROM [{}]", table), [])
                .map_err(|e| format!("Failed to clear {table}: {e}"))?;
        }

        for row_val in rows {
            let obj = row_val
                .as_object()
                .ok_or_else(|| format!("Row is not an object in {table}"))?;

            let vals: Vec<String> = columns
                .iter()
                .map(|c| {
                    match obj.get(c) {
                        Some(serde_json::Value::Null) | None => "NULL".to_string(),
                        Some(serde_json::Value::Number(n)) => n.to_string(),
                        Some(serde_json::Value::String(s)) => {
                            format!("'{}'", escape_sql_string(s))
                        }
                        Some(serde_json::Value::Bool(b)) => {
                            (if *b { "1" } else { "0" }).to_string()
                        }
                        Some(v) => format!(
                            "'{}'",
                            escape_sql_string(&serde_json::to_string(&v).unwrap_or_default())
                        ),
                    }
                })
                .collect();

            let col_list = col_names.join(", ");
            let sql = format!(
                "{} INTO [{}] ({}) VALUES ({});",
                insert_verb(strategy),
                table,
                col_list,
                vals.join(", ")
            );
            conn.execute(&sql, [])
                .map_err(|e| format!("Failed to insert into {table}: {e}"))?;
        }

        total_rows += rows.len() as u64;
        details.push(format!("{table}: {} rows", rows.len()));
    }

    Ok((total_rows, details))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn position(name: &str) -> usize {
        SYNC_TABLES
            .iter()
            .position(|t| t.name == name)
            .unwrap_or_else(|| panic!("{name} is not in SYNC_TABLES"))
    }

    /// Rows carry foreign keys that are not declared as constraints, so nothing
    /// stops a child arriving before its parent — it simply points at nothing
    /// afterwards, silently. The order is a rule, not a preference.
    #[test]
    fn parents_replicate_before_their_children() {
        assert!(position("trading_sessions") < position("orders"));
        assert!(position("orders") < position("order_items"));
        assert!(position("parked_sessions") < position("parked_session_cart_items"));
        assert!(position("stock_items") < position("stock_movements"));
        assert!(position("stock_items") < position("stock_assignments"));
        assert!(position("stock_movements") < position("stock_assignments"));
        assert!(position("stock_assignments") < position("inventory_snapshots"));
        assert!(position("inventory_snapshots") < position("oversell_events"));
    }

    /// The ledger and the two logs beside it are append-only. Replacing or
    /// clearing them would let a lagging device destroy rows it has not seen —
    /// see docs/03-INVARIANTS.md, invariant 1.
    #[test]
    fn append_only_tables_are_declared_append_only() {
        for name in ["stock_movements", "inventory_snapshots", "oversell_events"] {
            assert_eq!(
                strategy_for(name),
                WriteStrategy::Append,
                "{name} must stay append-only",
            );
        }
    }

    /// Everything that was replicated before this change keeps replicating
    /// exactly as it did. The strategy is new; their behaviour is not.
    #[test]
    fn state_tables_keep_replacing() {
        for name in [
            "menu_items", "app_categories", "trading_events", "trading_sessions",
            "cost_entries", "orders", "order_items", "parked_sessions",
            "parked_session_cart_items", "stock_items", "stock_assignments", "app_state",
        ] {
            assert_eq!(strategy_for(name), WriteStrategy::Replace, "{name}");
        }
    }

    #[test]
    fn the_verb_follows_the_strategy() {
        let columns = vec!["id".to_string(), "delta".to_string(), "note".to_string()];
        let row = vec![
            serde_json::Value::String("m'1".to_string()),
            serde_json::json!(-2.5),
            serde_json::Value::Null,
        ];
        assert_eq!(
            row_to_insert_sql("stock_movements", WriteStrategy::Append, &columns, &row),
            "INSERT OR IGNORE INTO [stock_movements] ([id], [delta], [note]) VALUES ('m''1', -2.5, NULL);",
        );
        assert_eq!(
            row_to_insert_sql("orders", WriteStrategy::Replace, &columns, &row),
            "INSERT OR REPLACE INTO [orders] ([id], [delta], [note]) VALUES ('m''1', -2.5, NULL);",
        );
    }
}
