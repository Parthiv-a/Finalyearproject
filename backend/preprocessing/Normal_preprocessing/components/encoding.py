import pandas as pd
from sklearn.preprocessing import LabelEncoder

def apply(df: pd.DataFrame):
    # Get all object (categorical) columns
    cat_cols = df.select_dtypes(include=['object']).columns
    
    # Threshold: If unique values > 50, use Label Encoding instead of One-Hot
    # This prevents creating thousands of columns which hangs the process
    OHE_THRESHOLD = 50 
    
    print(f"   [Encoding] Found {len(cat_cols)} categorical columns.")

    for col in cat_cols:
        # Convert to string to ensure consistent types
        df[col] = df[col].astype(str)
        num_unique = df[col].nunique()
        
        if num_unique > OHE_THRESHOLD:
            # Check if it's likely an ID (almost all values are unique)
            if num_unique > 0.9 * len(df) and len(df) > 100:
                print(f"   [Encoding] Dropping ID-like column: {col} ({num_unique} unique)")
                df.drop(columns=[col], inplace=True)
            else:
                print(f"   [Encoding] Label Encoding: {col} ({num_unique} unique)")
                le = LabelEncoder()
                df[col] = le.fit_transform(df[col])
        else:
            print(f"   [Encoding] One-Hot Encoding: {col} ({num_unique} unique)")
            # One-hot encode this specific column
            df = pd.get_dummies(df, columns=[col], drop_first=True)
            
    return df
