//! Extension-based auto-routing rules for incoming browser downloads.
//! Routes files into `/Downloads`, `/Videos`, `/Games`, or `/Archives` safely.

use crate::{Result, VirtualPath};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutingRule {
    pub id: String,
    pub extension: String,
    pub target_folder: String,
}

#[derive(Debug, Clone)]
pub struct FolderRouter {
    rules: Vec<RoutingRule>,
}

impl Default for FolderRouter {
    fn default() -> Self {
        Self {
            rules: vec![
                RoutingRule {
                    id: "rule-iso".into(),
                    extension: "iso".into(),
                    target_folder: "/Downloads".into(),
                },
                RoutingRule {
                    id: "rule-video".into(),
                    extension: "mov".into(),
                    target_folder: "/Videos".into(),
                },
                RoutingRule {
                    id: "rule-mp4".into(),
                    extension: "mp4".into(),
                    target_folder: "/Videos".into(),
                },
                RoutingRule {
                    id: "rule-pak".into(),
                    extension: "pak".into(),
                    target_folder: "/Games".into(),
                },
                RoutingRule {
                    id: "rule-tar".into(),
                    extension: "tar".into(),
                    target_folder: "/Archives".into(),
                },
            ],
        }
    }
}

impl FolderRouter {
    pub fn with_rules(rules: Vec<RoutingRule>) -> Self {
        Self { rules }
    }

    pub fn rules(&self) -> &[RoutingRule] {
        &self.rules
    }

    pub fn add_rule(&mut self, extension: &str, target_folder: &str) -> Result<&[RoutingRule]> {
        let clean_ext = extension.trim().trim_start_matches('.').to_ascii_lowercase();
        if clean_ext.is_empty()
            || clean_ext.len() > 12
            || !clean_ext.chars().all(|c| c.is_ascii_alphanumeric())
        {
            return Err(crate::YourByteError::InvalidPath(
                "Extension must be 1-12 alphanumeric characters".into(),
            ));
        }

        const VALID_FOLDERS: [&str; 4] = ["/Downloads", "/Videos", "/Games", "/Archives"];
        if !VALID_FOLDERS.contains(&target_folder) {
            return Err(crate::YourByteError::InvalidPath(
                "Target folder must be /Downloads, /Videos, /Games, or /Archives".into(),
            ));
        }

        self.rules.retain(|r| r.extension != clean_ext);
        self.rules.push(RoutingRule {
            id: format!("rule-{clean_ext}"),
            extension: clean_ext,
            target_folder: target_folder.to_string(),
        });
        Ok(&self.rules)
    }

    pub fn remove_rule(&mut self, id: &str) -> &[RoutingRule] {
        self.rules.retain(|r| r.id != id);
        &self.rules
    }

    /// Resolves a safe virtual destination path for a filename using matching extension rules.
    pub fn resolve_destination(&self, filename: &str) -> Result<VirtualPath> {
        let clean_name = filename.rsplit(['/', '\\']).next().unwrap_or(filename);
        let ext = clean_name
            .rsplit('.')
            .next()
            .unwrap_or("")
            .to_ascii_lowercase();

        let folder = self
            .rules
            .iter()
            .find(|r| r.extension.eq_ignore_ascii_case(&ext))
            .map(|r| r.target_folder.as_str())
            .unwrap_or("/Downloads");

        VirtualPath::parse(&format!("{folder}/{clean_name}"))
    }
}
