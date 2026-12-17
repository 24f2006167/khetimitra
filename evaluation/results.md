# Evaluation results

44 held-out test messages (22 questions, 22 complaints of which 8 repeat an earlier complaint), in 10 languages. None of them appear in the data the product matches against.

| Task | KhetiMitra (Param 2 Embedding) | Keyword search (BM25) |
|---|---|---|
| Question or complaint, correct | 41/44 (93%) | 31/44 (70%) |
| Right advisory ranked 1st | 20/22 (91%) | 0/22 (0%) |
| Right advisory in top 3 | 21/22 (95%) | 0/22 (0%) |
|   same, non-English questions only | 14/15 (93%) | 0/15 (0%) |
| Complaint sent to right department | 20/22 (91%) | 11/22 (50%) |
| Repeat complaint: right earlier complaint found | 8/8 (100%) | 1/8 (12%) |

## Flagging repeats: choosing the threshold

A complaint is flagged as a repeat when its closest earlier complaint scores at or above the threshold. 8 test complaints are real repeats; 14 are new.

| Threshold | Repeats caught | New complaints wrongly flagged |
|---|---|---|
| 0.70 | 8/8 (100%) | 10/14 (71%) |
| 0.75 | 8/8 (100%) | 5/14 (36%) |
| 0.80 | 8/8 (100%) | 4/14 (29%) |
| 0.82 | 8/8 (100%) | 2/14 (14%) |
| 0.84 | 8/8 (100%) | 0/14 (0%) |
| 0.86 | 6/8 (75%) | 0/14 (0%) |
| 0.90 | 4/8 (50%) | 0/14 (0%) |

## By language (KhetiMitra)

Question: right advisory in top 3. Complaint: right department.

| Language | Correct |
|---|---|
| bn | 2/3 (67%) |
| en | 14/15 (93%) |
| gu | 2/2 (100%) |
| hi | 7/7 (100%) |
| kn | 2/2 (100%) |
| mr | 4/4 (100%) |
| or | 1/1 (100%) |
| pa | 3/4 (75%) |
| ta | 3/3 (100%) |
| te | 3/3 (100%) |

Every query and both systems' outputs: [outputs.csv](outputs.csv).
