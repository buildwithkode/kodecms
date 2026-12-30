import { migrationProblems, pluginSchemaName, splitSql } from './plugin-migrations';

describe('plugin migrations', () => {
  it('names each plugin its own schema', () => {
    expect(pluginSchemaName('my-shop')).toBe('plugin_my_shop');
    expect(pluginSchemaName('Word.Count')).toBe('plugin_word_count');
    expect(pluginSchemaName('x'.repeat(80)).length).toBe(63); // Postgres' identifier limit
  });

  it('accepts a good list and reports what is wrong with a bad one', () => {
    expect(migrationProblems(undefined)).toEqual([]);
    expect(migrationProblems([{ id: '001_init', sql: 'CREATE TABLE a (id int)' }])).toEqual([]);
    expect(migrationProblems('nope')).toEqual(['"migrations" must be a list']);
    expect(migrationProblems([{ id: '001', sql: 'x' }, { id: '001', sql: 'y' }])).toEqual(['migration "001" is listed twice']);
    expect(migrationProblems([{ id: '../evil', sql: 'x' }])[0]).toMatch(/id must be/);
    expect(migrationProblems([{ id: '002', sql: '  ' }])[0]).toMatch(/sql must be SQL text/);
  });

  it('splits statements on top-level semicolons only', () => {
    expect(splitSql('CREATE TABLE a (id int); CREATE INDEX a_i ON a (id);')).toEqual([
      'CREATE TABLE a (id int)',
      'CREATE INDEX a_i ON a (id)',
    ]);
  });

  it('keeps quoted text, dollar-quoted bodies and comments whole', () => {
    const sql = `
      -- a comment; with a semicolon
      INSERT INTO a (t) VALUES ('it''s; fine');
      /* block; comment */
      CREATE FUNCTION touch() RETURNS trigger AS $$
      BEGIN NEW.updated_at := now(); RETURN NEW; END;
      $$ LANGUAGE plpgsql;
      CREATE TABLE "odd;name" (id int);
      SELECT $tag$ a;b $tag$;
    `;
    const parts = splitSql(sql);
    expect(parts).toHaveLength(4);
    expect(parts[0]).toContain(`'it''s; fine'`);
    expect(parts[1]).toContain('RETURN NEW; END;');
    expect(parts[2]).toContain('"odd;name"');
    expect(parts[3]).toBe('SELECT $tag$ a;b $tag$');
  });

  it('drops empty statements and comment-only leftovers', () => {
    expect(splitSql(';;  ; -- trailing note\n')).toEqual([]);
  });

  it('leaves positional parameters alone', () => {
    expect(splitSql('UPDATE a SET t = $1 WHERE id = $2; SELECT 1')).toEqual(['UPDATE a SET t = $1 WHERE id = $2', 'SELECT 1']);
  });
});
