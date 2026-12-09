# Common Resource Management Command Patterns

## Adding Resources

```bash
# Local file
ov add-resource ./docs/api.md

# Local directory with filters
ov add-resource ./project --include "*.py,*.md" --ignore-dirs "node_modules"

# URL
ov add-resource https://example.com/guide.md

# Git repository with watch
ov add-resource https://github.com/nguyenthuan155632/vibe-king \
  --to "vibe://resources/repos/VibeKing" \
  --watch-interval 60

# To specific location with wait
ov add-resource ./docs --to "vibe://resources/docs/" --wait

# Auto-create parent path
ov add-resource ./guide.md -p "vibe://resources/docs/{calendar:today}"
```

## Browsing Resources

```bash
# List top-level resources
ov ls vibe://resources/

# Recursive listing
ov ls vibe://resources/my-project/ --recursive

# Tree view (limited depth)
ov tree vibe://resources/my-project/ --level-limit 3

# Simple path list
ov ls vibe://resources/ --simple

# File stats
ov stat vibe://resources/docs/api.md
```

## Reading Content

```bash
# Full content
ov read vibe://resources/docs/api.md

# With line range
ov read vibe://resources/docs/api.md --offset 10 --limit 20

# Abstract (directory)
ov abstract vibe://resources/docs/

# Overview (directory)
ov overview vibe://resources/docs/
```

## Writing Content

```bash
# Replace existing file
ov write vibe://resources/docs/api.md \
  --content "# Updated\n\nNew content." \
  --wait

# Create new file
ov write vibe://resources/docs/new.md \
  --content "# New doc" \
  --mode create

# Append to existing
ov write vibe://resources/docs/notes.md \
  --content "\nNew line." \
  --mode append
```

## Directory Management

```bash
# Create directory
ov mkdir vibe://resources/new-project/

# Create with description
ov mkdir vibe://resources/new-project/ --description "Project docs"

# Move
ov mv vibe://resources/old-name/ vibe://resources/new-name/

# Remove file
ov rm vibe://resources/docs/old.md

# Remove directory recursively
ov rm vibe://resources/old-project/ --recursive
```

## Searching Resources

```bash
# Grep content
ov grep "TODO" --uri vibe://resources/ --ignore-case

# Glob files
ov glob "**/*.md" --uri vibe://resources/
ov glob "**/*.py" --uri vibe://resources/
```

## Watch Task Management

```bash
# List active watches
ov task watch ls --active-only

# Inspect a watch
ov task watch show vibe://resources/guide.md

# Pause / resume
ov task watch pause vibe://resources/guide.md
ov task watch resume vibe://resources/guide.md

# Update interval
ov task watch update vibe://resources/guide.md --interval 30

# Trigger immediate refresh
ov task watch trigger vibe://resources/guide.md

# Remove watch
ov task watch rm vibe://resources/guide.md

# Cancel via add-resource
ov add-resource https://example.com/guide.md \
  --to "vibe://resources/guide.md" \
  --watch-interval 0
```

## OVPack Operations

```bash
# Export
ov export vibe://resources/my-project/ ./backups/my-project.ovpack

# Import
ov import ./backups/my-project.ovpack vibe://resources/imported/

# Backup all public scopes
ov backup ./backups/vibeking.ovpack

# Restore from backup
ov restore ./backups/vibeking.ovpack --on-conflict overwrite
```

## Searching Resources

```bash
# Semantic find across all context
ov find "how to handle API rate limits"

# Find within specific scope
ov find "authentication flow" --uri "vibe://resources/my-project"

# Find with time filter
ov find "invoice" --after 7d --time-field created_at

# Find L0 abstracts only
ov find "overview" --level 0

# Context-aware search
ov search "best practices" --session-id abc123

# Search with intent analysis
ov search "how to implement OAuth 2.0"

# Combined: search then read
ov find "authentication" --uri "vibe://resources/project-A"
ov overview vibe://resources/project-A/backend
ov read vibe://resources/project-A/backend/auth.md
```
