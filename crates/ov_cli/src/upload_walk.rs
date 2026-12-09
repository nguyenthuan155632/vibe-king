//! Selects the files of a local directory that are worth uploading.
//!
//! The server scans an uploaded directory again and discards dot files, symlinks,
//! well-known build/VCS directories and everything matched by `.gitignore`.
//! Applying the same rules before compression keeps those files out of the archive.

use std::fs;
use std::path::{Path, PathBuf};

use ignore::Match;
use ignore::gitignore::{Gitignore, GitignoreBuilder};

use crate::error::{Error, Result};

/// Directory names the server never descends into.
const DEFAULT_IGNORE_DIRS: &[&str] = &[
    ".git",
    ".svn",
    ".hg",
    ".idea",
    ".vscode",
    "__pycache__",
    "node_modules",
    "venv",
    ".venv",
    "env",
    ".env",
    "dist",
    "build",
    "target",
    "bin",
    "obj",
    ".DS_Store",
];

const GITIGNORE_FILE: &str = ".gitignore";

#[derive(Debug)]
pub(crate) struct UploadFile {
    pub path: PathBuf,
    pub relative: PathBuf,
}

#[derive(Debug)]
pub(crate) struct SkippedEntry {
    pub relative: String,
    pub reason: &'static str,
}

#[derive(Debug)]
pub(crate) struct UploadWalk {
    pub files: Vec<UploadFile>,
    pub total_size: u64,
    /// Pruned directories count as one entry each, whatever they contain.
    pub skipped: Vec<SkippedEntry>,
}

fn parse_ignore_dirs(ignore_dirs: Option<&str>) -> Vec<String> {
    ignore_dirs
        .map(|s| {
            s.split(',')
                .map(|d| d.trim().to_string())
                .filter(|d| !d.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

fn matches_ignore_dirs(relative: &str, name: &str, ignore_list: &[String]) -> bool {
    ignore_list.iter().any(|pattern| {
        if pattern.contains('/') {
            relative == pattern.trim_start_matches("./").trim_end_matches('/')
        } else {
            pattern == name
        }
    })
}

/// Loads `dir/.gitignore` the way the server interprets it.
///
/// The server rewrites the patterns of a nested `.gitignore` to root-relative ones
/// and anchors any pattern containing a slash, including one whose only slash is
/// the trailing one (`tmp/`). Git would match that at any depth; anchoring it here
/// keeps this walk from dropping files the server would have kept.
fn load_gitignore(dir: &Path, is_root: bool) -> Option<Gitignore> {
    let path = dir.join(GITIGNORE_FILE);
    if !path.is_file() {
        return None;
    }
    let content = fs::read(&path).ok()?;
    let content = String::from_utf8_lossy(&content);
    let mut builder = GitignoreBuilder::new(dir);
    for line in content.lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (negation, pattern) = match line.strip_prefix('!') {
            Some(rest) => ("!", rest),
            None => ("", line),
        };
        let only_trailing_slash = !pattern.starts_with('/')
            && pattern.contains('/')
            && !pattern.trim_end_matches('/').contains('/');
        let anchored;
        let line = if !is_root && only_trailing_slash {
            anchored = format!("{negation}/{pattern}");
            anchored.as_str()
        } else {
            line
        };
        // An unparsable pattern is dropped: the file stays in and the server decides.
        let _ = builder.add_line(None, line);
    }
    builder.build().ok()
}

fn is_gitignored(stack: &[Gitignore], path: &Path, is_dir: bool) -> bool {
    for gitignore in stack.iter().rev() {
        match gitignore.matched(path, is_dir) {
            Match::Ignore(_) => return true,
            Match::Whitelist(_) => return false,
            Match::None => {}
        }
    }
    false
}

struct Walker<'a> {
    root: &'a Path,
    ignore_list: Vec<String>,
    server_filters: bool,
    walk: UploadWalk,
}

impl Walker<'_> {
    fn skip(&mut self, relative: String, reason: &'static str) {
        self.walk.skipped.push(SkippedEntry { relative, reason });
    }

    fn dir_skip_reason(
        &self,
        path: &Path,
        relative: &str,
        name: &str,
        stack: &[Gitignore],
    ) -> Option<&'static str> {
        if self.server_filters {
            if name.starts_with('.') {
                return Some("dot directory");
            }
            if DEFAULT_IGNORE_DIRS.contains(&name) {
                return Some("default ignored directory");
            }
        }
        if matches_ignore_dirs(relative, name, &self.ignore_list) {
            return Some("--ignore-dirs");
        }
        if self.server_filters && is_gitignored(stack, path, true) {
            return Some("gitignore");
        }
        None
    }

    fn visit(&mut self, dir: &Path, stack: &mut Vec<Gitignore>) {
        let Ok(read_dir) = fs::read_dir(dir) else {
            return;
        };
        let pushed = self.server_filters
            && load_gitignore(dir, dir == self.root)
                .map(|gitignore| stack.push(gitignore))
                .is_some();

        let mut entries: Vec<_> = read_dir.filter_map(|entry| entry.ok()).collect();
        entries.sort_by_key(|entry| entry.file_name());

        for entry in entries {
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            let path = entry.path();
            let relative_path = path.strip_prefix(self.root).unwrap_or(&path).to_path_buf();
            let relative = relative_path.to_string_lossy().replace('\\', "/");
            let name = entry.file_name();
            let name = name.to_string_lossy();

            if file_type.is_dir() {
                match self.dir_skip_reason(&path, &relative, &name, stack) {
                    Some(reason) => self.skip(relative, reason),
                    None => self.visit(&path, stack),
                }
                continue;
            }

            if self.server_filters {
                if file_type.is_symlink() {
                    self.skip(relative, "symlink");
                    continue;
                }
                // `.gitignore` files travel with the archive so the server can
                // apply them again with its own matcher.
                if name != GITIGNORE_FILE {
                    if name.starts_with('.') {
                        self.skip(relative, "dot file");
                        continue;
                    }
                    if is_gitignored(stack, &path, false) {
                        self.skip(relative, "gitignore");
                        continue;
                    }
                }
            }

            // Follows symlinks: without the server filters a link to a file is sent
            // as that file, a link to a directory is not descended into.
            let Ok(metadata) = fs::metadata(&path) else {
                continue;
            };
            if !metadata.is_file() {
                continue;
            }
            self.walk.total_size += metadata.len();
            self.walk.files.push(UploadFile {
                path,
                relative: relative_path,
            });
        }

        if pushed {
            stack.pop();
        }
    }
}

/// Walks `root` and returns the files to put into the upload archive.
///
/// `--ignore-dirs` entries are always honoured. With `server_filters` the walk also
/// skips what the server-side directory scan discards: symlinks, dot files and dot
/// directories, the default ignored directory names and paths matched by the
/// `.gitignore` files found at or below `root`. Files the server filters by other
/// means (extensions, include/exclude patterns, empty files) are left in.
pub(crate) fn walk_upload_directory(
    root: &Path,
    ignore_dirs: Option<&str>,
    server_filters: bool,
) -> Result<UploadWalk> {
    if !root.is_dir() {
        return Err(Error::InvalidPath(format!(
            "Path {} is not a directory",
            root.display()
        )));
    }

    let mut walker = Walker {
        root,
        ignore_list: parse_ignore_dirs(ignore_dirs),
        server_filters,
        walk: UploadWalk {
            files: Vec::new(),
            total_size: 0,
            skipped: Vec::new(),
        },
    };
    walker.visit(root, &mut Vec::new());
    let walk = walker.walk;

    let has_content = walk
        .files
        .iter()
        .any(|file| !server_filters || file.relative.file_name() != Some(GITIGNORE_FILE.as_ref()));
    if !has_content {
        let hint = if walk.skipped.is_empty() {
            String::new()
        } else if server_filters {
            format!(
                " ({} entries were skipped as ignored; check .gitignore and --ignore-dirs, or pass --no-gitignore)",
                walk.skipped.len()
            )
        } else {
            format!(
                " ({} entries were skipped by --ignore-dirs)",
                walk.skipped.len()
            )
        };
        return Err(Error::Client(format!(
            "No files to upload in {}{hint}",
            root.display()
        )));
    }

    Ok(walk)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn tree(files: &[(&str, &str)]) -> TempDir {
        let dir = tempfile::tempdir().unwrap();
        for (relative, content) in files {
            let path = dir.path().join(relative);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, content).unwrap();
        }
        dir
    }

    fn selected(root: &Path, ignore_dirs: Option<&str>, server_filters: bool) -> Vec<String> {
        walk_upload_directory(root, ignore_dirs, server_filters)
            .unwrap()
            .files
            .iter()
            .map(|file| file.relative.to_string_lossy().replace('\\', "/"))
            .collect()
    }

    #[test]
    fn root_gitignore_filters_files_and_directories() {
        let dir = tree(&[
            (".gitignore", "*.log\n/uploads/\ndumps\n"),
            ("src/main.rs", "fn main() {}"),
            ("src/debug.log", "x"),
            ("app.log", "x"),
            ("uploads/a.bin", "x"),
            ("src/uploads/kept.txt", "x"),
            ("data/dumps/big.sql", "x"),
        ]);

        assert_eq!(
            selected(dir.path(), None, true),
            [".gitignore", "src/main.rs", "src/uploads/kept.txt"]
        );
    }

    #[test]
    fn nested_gitignore_applies_below_its_directory_only() {
        let dir = tree(&[
            ("a.tmp", "x"),
            ("sub/.gitignore", "*.tmp\n/local.txt\n"),
            ("sub/a.tmp", "x"),
            ("sub/deep/b.tmp", "x"),
            ("sub/local.txt", "x"),
            ("sub/deep/local.txt", "x"),
            ("sub/keep.txt", "x"),
        ]);

        assert_eq!(
            selected(dir.path(), None, true),
            [
                "a.tmp",
                "sub/.gitignore",
                "sub/deep/local.txt",
                "sub/keep.txt"
            ]
        );
    }

    #[test]
    fn nested_gitignore_overrides_parent_rules() {
        let dir = tree(&[
            (".gitignore", "*.log\n"),
            ("a.log", "x"),
            ("sub/.gitignore", "!*.log\n"),
            ("sub/b.log", "x"),
        ]);

        assert_eq!(
            selected(dir.path(), None, true),
            [".gitignore", "sub/.gitignore", "sub/b.log"]
        );
    }

    #[test]
    fn nested_trailing_slash_pattern_is_anchored_like_the_server() {
        let dir = tree(&[
            ("sub/.gitignore", "tmp/\n"),
            ("sub/tmp/a.txt", "x"),
            ("sub/deep/tmp/b.txt", "x"),
            ("sub/c.txt", "x"),
        ]);

        assert_eq!(
            selected(dir.path(), None, true),
            ["sub/.gitignore", "sub/c.txt", "sub/deep/tmp/b.txt"]
        );
    }

    #[test]
    fn negation_pattern_keeps_the_file() {
        let dir = tree(&[
            (".gitignore", "*.log\n!keep.log\n"),
            ("a.log", "x"),
            ("keep.log", "x"),
            ("sub/keep.log", "x"),
            ("sub/b.log", "x"),
        ]);

        assert_eq!(
            selected(dir.path(), None, true),
            [".gitignore", "keep.log", "sub/keep.log"]
        );
    }

    #[test]
    fn default_ignore_dirs_and_dot_entries_are_skipped() {
        let dir = tree(&[
            ("README.md", "x"),
            (".git/config", "x"),
            (".git/objects/ab/cdef", "x"),
            ("node_modules/pkg/index.js", "x"),
            ("web/node_modules/pkg/index.js", "x"),
            ("__pycache__/a.pyc", "x"),
            ("venv/lib.py", "x"),
            ("target/debug/app", "x"),
            ("dist/bundle.js", "x"),
            ("build/out.o", "x"),
            ("pkg/bin/tool", "x"),
            (".github/workflows/ci.yml", "x"),
            (".env", "SECRET=1"),
            ("src/.hidden", "x"),
            ("src/lib.rs", "x"),
        ]);

        let walk = walk_upload_directory(dir.path(), None, true).unwrap();
        let files: Vec<_> = walk
            .files
            .iter()
            .map(|file| file.relative.to_string_lossy().replace('\\', "/"))
            .collect();
        assert_eq!(files, ["README.md", "src/lib.rs"]);
        assert_eq!(walk.total_size, 2);
        // One entry per pruned directory, not per file below it.
        assert_eq!(walk.skipped.len(), 12);
        let git = walk
            .skipped
            .iter()
            .find(|entry| entry.relative == ".git")
            .unwrap();
        assert_eq!(git.reason, "dot directory");
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_are_skipped() {
        let dir = tree(&[("real.txt", "x"), ("docs/a.md", "x")]);
        std::os::unix::fs::symlink(dir.path().join("real.txt"), dir.path().join("link.txt"))
            .unwrap();
        std::os::unix::fs::symlink(dir.path().join("docs"), dir.path().join("docs-link")).unwrap();

        assert_eq!(selected(dir.path(), None, true), ["docs/a.md", "real.txt"]);
        // The unfiltered walk sends a linked file and never descends a linked directory.
        assert_eq!(
            selected(dir.path(), None, false),
            ["docs/a.md", "link.txt", "real.txt"]
        );
    }

    #[test]
    fn ignore_dirs_match_names_and_relative_paths() {
        let dir = tree(&[
            ("keep/a.txt", "x"),
            ("drafts/a.txt", "x"),
            ("keep/drafts/b.txt", "x"),
            ("storage/vectordb/c.txt", "x"),
            ("other/storage/vectordb/d.txt", "x"),
            ("docs/e.txt", "x"),
            ("keep/docs/f.txt", "x"),
        ]);

        for server_filters in [true, false] {
            assert_eq!(
                selected(
                    dir.path(),
                    Some("drafts, ./storage/vectordb ,docs/"),
                    server_filters
                ),
                [
                    "keep/a.txt",
                    "keep/docs/f.txt",
                    "other/storage/vectordb/d.txt"
                ]
            );
        }
    }

    #[test]
    fn disabling_server_filters_sends_everything_except_ignore_dirs() {
        let dir = tree(&[
            (".gitignore", "*.log\n"),
            ("a.log", "x"),
            (".git/config", "x"),
            ("node_modules/pkg/index.js", "x"),
            (".env", "x"),
            ("skip/b.txt", "x"),
            ("src/lib.rs", "x"),
        ]);

        let walk = walk_upload_directory(dir.path(), Some("skip"), false).unwrap();
        let files: Vec<_> = walk
            .files
            .iter()
            .map(|file| file.relative.to_string_lossy().replace('\\', "/"))
            .collect();
        assert_eq!(
            files,
            [
                ".env",
                ".git/config",
                ".gitignore",
                "a.log",
                "node_modules/pkg/index.js",
                "src/lib.rs"
            ]
        );
        assert_eq!(walk.skipped.len(), 1);
    }

    #[test]
    fn gitignore_is_honoured_outside_a_git_repository() {
        let dir = tree(&[
            (".gitignore", "secret/\n*.dump\n"),
            ("secret/key.txt", "x"),
            ("db.dump", "x"),
            ("notes.md", "x"),
        ]);
        assert!(!dir.path().join(".git").exists());

        assert_eq!(selected(dir.path(), None, true), [".gitignore", "notes.md"]);
    }

    #[test]
    fn gitignore_above_the_root_is_not_applied() {
        let dir = tree(&[(".gitignore", "*.md\n"), ("project/notes.md", "x")]);

        assert_eq!(
            selected(&dir.path().join("project"), None, true),
            ["notes.md"]
        );
    }

    #[test]
    fn empty_selection_is_an_error() {
        let dir = tree(&[
            (".gitignore", "*\n"),
            ("a.txt", "x"),
            ("node_modules/pkg/index.js", "x"),
        ]);

        let error = walk_upload_directory(dir.path(), None, true).unwrap_err();
        let message = error.to_string();
        assert!(message.contains("No files to upload"), "{message}");
        assert!(message.contains("--no-gitignore"), "{message}");

        let empty = tempfile::tempdir().unwrap();
        for server_filters in [true, false] {
            let error = walk_upload_directory(empty.path(), None, server_filters).unwrap_err();
            assert!(error.to_string().contains("No files to upload"));
        }
    }

    #[test]
    fn rejects_a_path_that_is_not_a_directory() {
        let dir = tree(&[("a.txt", "x")]);

        let error = walk_upload_directory(&dir.path().join("a.txt"), None, true).unwrap_err();
        assert!(matches!(error, Error::InvalidPath(_)), "{error:?}");
    }
}
